use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

pub const DEFAULT_TOGGLE_PANEL_SHORTCUT: &str = "Control+KeyE";
pub const DEFAULT_DIFF_WINDOW_SIZE: (f64, f64) = (1680.0, 1050.0);
pub const MIN_DIFF_WINDOW_SIZE: (f64, f64) = (720.0, 480.0);

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct SettingsFile {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    toggle_panel_shortcut: Option<String>,
    /// 逻辑像素 [宽, 高]；用户拖拽或在设置里改过才有值
    #[serde(default, skip_serializing_if = "Option::is_none")]
    diff_window_size: Option<[f64; 2]>,
    /// 生成提交信息用的 Agent id（见 agents.rs）；没选过时按默认优先级自动选
    #[serde(default, skip_serializing_if = "Option::is_none")]
    agent: Option<String>,
    /// 各 Agent 单独配置的模型名（agent_id -> model）；未配置表示跟随该 Agent 默认模型
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    agent_models: BTreeMap<String, String>,
}

pub fn settings_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("settings.json")
}

/// 文件不存在或损坏时按默认值处理
fn load_settings(app_data_dir: &Path) -> SettingsFile {
    fs::read_to_string(settings_path(app_data_dir))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn save_settings(app_data_dir: &Path, file: &SettingsFile) -> Result<(), String> {
    fs::create_dir_all(app_data_dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    let raw =
        serde_json::to_string_pretty(file).map_err(|e| format!("序列化设置失败: {e}"))?;
    fs::write(settings_path(app_data_dir), raw).map_err(|e| format!("写入设置失败: {e}"))
}

pub fn load_toggle_panel_shortcut(app_data_dir: &Path) -> String {
    load_settings(app_data_dir)
        .toggle_panel_shortcut
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_TOGGLE_PANEL_SHORTCUT.to_string())
}

pub fn save_toggle_panel_shortcut(app_data_dir: &Path, shortcut: &str) -> Result<(), String> {
    let mut file = load_settings(app_data_dir);
    file.toggle_panel_shortcut = Some(shortcut.to_string());
    save_settings(app_data_dir, &file)
}

pub fn load_diff_window_size(app_data_dir: &Path) -> (f64, f64) {
    load_settings(app_data_dir)
        .diff_window_size
        .map(|[w, h]| (w, h))
        .unwrap_or(DEFAULT_DIFF_WINDOW_SIZE)
}

/// 返回实际保存的值（不小于最小尺寸）
pub fn save_diff_window_size(
    app_data_dir: &Path,
    width: f64,
    height: f64,
) -> Result<(f64, f64), String> {
    if !width.is_finite() || !height.is_finite() {
        return Err("窗口尺寸无效".to_string());
    }
    let size = (
        width.round().max(MIN_DIFF_WINDOW_SIZE.0),
        height.round().max(MIN_DIFF_WINDOW_SIZE.1),
    );
    let mut file = load_settings(app_data_dir);
    file.diff_window_size = Some([size.0, size.1]);
    save_settings(app_data_dir, &file)?;
    Ok(size)
}

pub fn load_agent(app_data_dir: &Path) -> Option<String> {
    load_settings(app_data_dir).agent
}

pub fn save_agent(app_data_dir: &Path, agent: &str) -> Result<(), String> {
    let mut file = load_settings(app_data_dir);
    file.agent = Some(agent.to_string());
    save_settings(app_data_dir, &file)
}

pub fn load_agent_models(app_data_dir: &Path) -> BTreeMap<String, String> {
    load_settings(app_data_dir).agent_models
}

pub fn load_agent_model(app_data_dir: &Path, agent_id: &str) -> Option<String> {
    load_settings(app_data_dir)
        .agent_models
        .get(agent_id)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// 传入 None 或空白字符串表示恢复为该 Agent 的默认模型
pub fn save_agent_model(
    app_data_dir: &Path,
    agent_id: &str,
    model: Option<&str>,
) -> Result<(), String> {
    let mut file = load_settings(app_data_dir);
    match model.map(str::trim).filter(|s| !s.is_empty()) {
        Some(m) => {
            file.agent_models.insert(agent_id.to_string(), m.to_string());
        }
        None => {
            file.agent_models.remove(agent_id);
        }
    }
    save_settings(app_data_dir, &file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diff_window_size_round_trip_keeps_other_settings() {
        let dir = std::env::temp_dir().join(format!("asurada-settings-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        assert_eq!(load_diff_window_size(&dir), DEFAULT_DIFF_WINDOW_SIZE);

        save_toggle_panel_shortcut(&dir, "Alt+Super+KeyK").unwrap();
        assert_eq!(save_diff_window_size(&dir, 1200.4, 300.0).unwrap(), (1200.0, 480.0));
        assert_eq!(load_diff_window_size(&dir), (1200.0, 480.0));
        assert_eq!(load_toggle_panel_shortcut(&dir), "Alt+Super+KeyK");
        assert_eq!(load_agent(&dir), None);
        save_agent(&dir, "claude").unwrap();
        assert_eq!(load_agent(&dir).as_deref(), Some("claude"));
        assert_eq!(load_agent_model(&dir, "claude"), None);
        save_agent_model(&dir, "claude", Some(" haiku ")).unwrap();
        save_agent_model(&dir, "codex", Some("gpt-5-mini")).unwrap();
        assert_eq!(load_agent_model(&dir, "claude").as_deref(), Some("haiku"));
        assert_eq!(load_agent_model(&dir, "codex").as_deref(), Some("gpt-5-mini"));
        save_agent_model(&dir, "claude", Some("   ")).unwrap();
        assert_eq!(load_agent_model(&dir, "claude"), None);
        assert_eq!(load_agent_model(&dir, "codex").as_deref(), Some("gpt-5-mini"));
        assert_eq!(load_diff_window_size(&dir), (1200.0, 480.0));
        assert!(save_diff_window_size(&dir, f64::NAN, 800.0).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
