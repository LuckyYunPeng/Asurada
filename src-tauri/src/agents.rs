//! 本机 AI Agent：检测装了哪些，用选中的那个以非交互方式「给一段文字、要一行输出」。
//! 改动内容由 Asurada 读好放进提示词，Agent 不读仓库、不需要任何工具权限。
use serde::Serialize;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

pub struct AgentSpec {
    pub id: &'static str,
    pub name: &'static str,
    pub bin: &'static str,
    /// 模型参数之前的参数（如子命令 exec / run 与常规选项）
    pub args_before_model: &'static [&'static str],
    /// 模型参数之后的参数（如 codex 末尾的 `-`、kimi 的 `-p`）
    pub args_after_model: &'static [&'static str],
    pub model_flag: &'static str,
    /// 支持动态列出可用模型的 CLI 参数
    pub list_models_args: Option<&'static [&'static str]>,
    /// 快捷推荐的常用轻量模型（动态查不到或不支持列表命令时使用）
    pub suggested_models: &'static [&'static str],
    /// true：提示词作为最后一个参数传（Kimi / Cursor Agent 不读 stdin）；false：从 stdin 传
    pub is_prompt_arg: bool,
}

/// 顺序就是默认优先级：没选过时用第一个装了的
pub const AGENTS: &[AgentSpec] = &[
    AgentSpec {
        id: "pi",
        name: "pi",
        bin: "pi",
        args_before_model: &[
            "--no-session",
            "--no-extensions",
            "--no-mcp",
            "--no-skills",
            "--no-tools",
            "--thinking",
            "off",
        ],
        args_after_model: &["--print"],
        model_flag: "--model",
        list_models_args: Some(&["--list-models"]),
        suggested_models: &[],
        is_prompt_arg: false,
    },
    AgentSpec {
        id: "claude",
        name: "Claude Code",
        bin: "claude",
        args_before_model: &["-p", "--no-session-persistence", "--tools", ""],
        args_after_model: &[],
        model_flag: "--model",
        list_models_args: None,
        suggested_models: &["haiku", "sonnet"],
        is_prompt_arg: false,
    },
    AgentSpec {
        id: "codex",
        name: "Codex",
        bin: "codex",
        args_before_model: &[
            "exec",
            "--skip-git-repo-check",
            "--ephemeral",
            "--sandbox",
            "read-only",
            "--color",
            "never",
        ],
        args_after_model: &["-"],
        model_flag: "--model",
        list_models_args: None,
        suggested_models: &["gpt-5.1-codex-mini", "gpt-5-mini", "o4-mini"],
        is_prompt_arg: false,
    },
    AgentSpec {
        id: "grok",
        name: "Grok",
        bin: "grok",
        args_before_model: &[],
        args_after_model: &["-p", "-"],
        model_flag: "--model",
        list_models_args: None,
        suggested_models: &["grok-3-mini", "grok-3-fast"],
        is_prompt_arg: false,
    },
    AgentSpec {
        id: "opencode",
        name: "OpenCode",
        bin: "opencode",
        args_before_model: &["run"],
        args_after_model: &[],
        model_flag: "--model",
        list_models_args: Some(&["models"]),
        suggested_models: &[],
        is_prompt_arg: false,
    },
    AgentSpec {
        id: "cursor",
        name: "Cursor Agent",
        bin: "cursor-agent",
        args_before_model: &["-p", "--output-format", "text"],
        args_after_model: &[],
        model_flag: "--model",
        list_models_args: Some(&["--list-models"]),
        suggested_models: &[],
        is_prompt_arg: true,
    },
    AgentSpec {
        id: "kimi",
        name: "Kimi",
        bin: "kimi",
        args_before_model: &[],
        args_after_model: &["-p"],
        model_flag: "--model",
        list_models_args: None,
        suggested_models: &[],
        is_prompt_arg: true,
    },
];

/// 启动检查用：codex 冷启动实测要 20 秒
pub const PROBE_TIMEOUT: Duration = Duration::from_secs(30);
pub const PROBE_PROMPT: &str = "只回复 OK，不要解释。";
pub const COMMIT_TIMEOUT: Duration = Duration::from_secs(120);
const LIST_MODELS_TIMEOUT: Duration = Duration::from_secs(6);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub is_installed: bool,
}

pub fn list() -> Vec<AgentInfo> {
    AGENTS
        .iter()
        .map(|a| AgentInfo {
            id: a.id,
            name: a.name,
            is_installed: find_bin(a.bin).is_some(),
        })
        .collect()
}

pub fn find(id: &str) -> Option<&'static AgentSpec> {
    AGENTS.iter().find(|a| a.id == id)
}

/// 保存的 Agent 还装着就用它，否则按 AGENTS 顺序用第一个装了的
pub fn resolve(saved: Option<&str>) -> Option<&'static AgentSpec> {
    saved
        .and_then(find)
        .filter(|a| find_bin(a.bin).is_some())
        .or_else(|| AGENTS.iter().find(|a| find_bin(a.bin).is_some()))
}

/// PATH 在启动时已从登录 shell 继承（lib.rs），Finder 打开也能找到 nvm 等装的命令
fn find_bin(bin: &str) -> Option<PathBuf> {
    let paths = std::env::var_os("PATH")?;
    std::env::split_paths(&paths)
        .map(|dir| dir.join(bin))
        .find(|p| is_executable(p))
}

fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    path.metadata()
        .map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}

fn build_args(spec: &AgentSpec, model: Option<&str>) -> Vec<String> {
    let mut args: Vec<String> = spec
        .args_before_model
        .iter()
        .map(|s| (*s).to_string())
        .collect();
    if let Some(model) = model.map(str::trim).filter(|s| !s.is_empty()) {
        args.push(spec.model_flag.to_string());
        args.push(model.to_string());
    }
    args.extend(spec.args_after_model.iter().map(|s| (*s).to_string()));
    args
}

/// 查询该 Agent 可选的模型列表：优先调用 CLI 动态获取，失败或不支持时回退到快捷推荐列表
pub fn list_models(spec: &AgentSpec) -> Vec<String> {
    if let (Some(bin), Some(list_args)) = (find_bin(spec.bin), spec.list_models_args) {
        let mut cmd = Command::new(bin);
        cmd.args(list_args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Ok(RunOutcome::Completed(output)) = run_with_timeout(cmd, None, LIST_MODELS_TIMEOUT)
        {
            if output.status.success() {
                let stdout = String::from_utf8_lossy(&output.stdout);
                let parsed = parse_model_list(spec.id, &stdout);
                if !parsed.is_empty() {
                    return parsed;
                }
            }
        }
    }
    spec.suggested_models
        .iter()
        .map(|s| (*s).to_string())
        .collect()
}

fn strip_ansi(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\x1b' && chars.peek() == Some(&'[') {
            chars.next();
            for next in chars.by_ref() {
                if ('@'..='~').contains(&next) {
                    break;
                }
            }
        } else {
            out.push(ch);
        }
    }
    out
}

fn looks_like_model_token(token: &str) -> bool {
    !token.is_empty()
        && !token.starts_with('-')
        && token
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '-' | '_' | '.' | ':' | '@'))
        && token.chars().any(|c| c.is_ascii_alphanumeric())
}

fn parse_model_list(agent_id: &str, raw: &str) -> Vec<String> {
    let clean = strip_ansi(raw);
    let mut models = Vec::new();
    let mut push_unique = |item: String| {
        if !item.is_empty() && !models.contains(&item) {
            models.push(item);
        }
    };

    for line in clean.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty()
            || trimmed.starts_with('#')
            || trimmed.chars().all(|c| matches!(c, '-' | '=' | '─' | ' '))
        {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("available models")
            || lower.starts_with("provider")
            || lower.starts_with("model ")
            || lower.starts_with("no models")
            || lower.starts_with("tip:")
        {
            continue;
        }
        let cols: Vec<&str> = trimmed.split_whitespace().collect();
        if cols.is_empty() {
            continue;
        }
        match agent_id {
            // pi --list-models 常见列格式：`provider  model  context  ...`
            "pi" => {
                if cols.len() >= 2
                    && looks_like_model_token(cols[0])
                    && looks_like_model_token(cols[1])
                    && !cols[0].contains('/')
                {
                    push_unique(format!("{}/{}", cols[0], cols[1]));
                } else if looks_like_model_token(cols[0]) {
                    push_unique(cols[0].to_string());
                }
            }
            // opencode models / cursor-agent --list-models 首个有效 token 即模型 id
            _ => {
                let first = cols[0].trim_start_matches(['*', '•', '-']);
                if looks_like_model_token(first) {
                    push_unique(first.to_string());
                }
            }
        }
    }
    models
}

/// 返回清理后的第一行输出；失败时错误信息带上 Agent 名字
pub fn run_agent(
    spec: &AgentSpec,
    model: Option<&str>,
    prompt: &str,
    timeout: Duration,
) -> Result<String, String> {
    let bin = find_bin(spec.bin).ok_or_else(|| format!("{} 未安装或不在 PATH 中", spec.name))?;
    let mut cmd = Command::new(bin);
    cmd.args(build_args(spec, model))
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if spec.is_prompt_arg {
        cmd.arg(prompt).stdin(Stdio::null());
    } else {
        cmd.stdin(Stdio::piped());
    }
    // 在临时目录跑：不加载项目里的 AGENTS.md / CLAUDE.md 等，省 token 也更快
    if let Ok(temp) = std::env::temp_dir().canonicalize() {
        cmd.current_dir(temp);
    }
    let input = (!spec.is_prompt_arg).then(|| prompt.to_string());

    match run_with_timeout(cmd, input, timeout).map_err(|e| format!("{} {e}", spec.name))? {
        RunOutcome::Completed(output) => {
            let stdout = String::from_utf8_lossy(&output.stdout);
            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                let detail = tail_lines(if stderr.trim().is_empty() { &stdout } else { &stderr }, 3);
                return Err(if detail.is_empty() {
                    format!("{} 调用失败，退出码 {}", spec.name, output.status.code().unwrap_or(-1))
                } else {
                    format!("{} 调用失败：{detail}", spec.name)
                });
            }
            clean_line(&stdout).ok_or_else(|| format!("{} 没有返回内容", spec.name))
        }
        RunOutcome::TimedOut => Err(format!(
            "{} 在 {} 秒内没有响应，请检查它的登录状态或网络",
            spec.name,
            timeout.as_secs()
        )),
    }
}

/// 有的 Agent 失败时会把整段提示词回显到 stderr，只取最后几行
fn tail_lines(text: &str, count: usize) -> String {
    let lines: Vec<&str> = text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    lines[lines.len().saturating_sub(count)..].join("\n")
}

/// 取第一行非空文本，去掉 Markdown 列表符、加粗、反引号和成对的引号（Kimi 会输出「• **OK**」）
fn clean_line(text: &str) -> Option<String> {
    let line = text.lines().map(str::trim).find(|l| !l.is_empty())?;
    let mut line = line
        .trim_start_matches(['•', '-', '*', ' '])
        .trim_matches(['*', '`'])
        .trim();
    for quote in ['"', '\'', '“'] {
        let close = if quote == '“' { '”' } else { quote };
        if line.len() > 1 && line.starts_with(quote) && line.ends_with(close) {
            line = line[quote.len_utf8()..line.len() - close.len_utf8()].trim();
        }
    }
    (!line.is_empty()).then(|| line.to_string())
}

enum RunOutcome {
    Completed(Output),
    TimedOut,
}

fn run_with_timeout(
    mut cmd: Command,
    input: Option<String>,
    timeout: Duration,
) -> Result<RunOutcome, String> {
    {
        use std::os::unix::process::CommandExt;
        // 独立进程组，超时能连同子进程一起杀掉
        cmd.process_group(0);
    }
    let mut child = cmd.spawn().map_err(|e| format!("无法启动：{e}"))?;
    // 另起线程写 stdin：输入很大时边写边让子进程输出，避免互相等管道
    if let (Some(mut stdin), Some(input)) = (child.stdin.take(), input) {
        thread::spawn(move || {
            if let Err(e) = stdin.write_all(input.as_bytes()) {
                eprintln!("Asurada: 写入 Agent stdin 失败 ({e})");
            }
        });
    }
    let pid = child.id();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(child.wait_with_output());
    });

    match rx.recv_timeout(timeout) {
        Ok(Ok(output)) => Ok(RunOutcome::Completed(output)),
        Ok(Err(e)) => Err(format!("运行失败：{e}")),
        Err(mpsc::RecvTimeoutError::Timeout) => {
            let _ = Command::new("kill")
                .args(["-9", &format!("-{pid}")])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
            let _ = rx.recv_timeout(Duration::from_secs(2));
            Ok(RunOutcome::TimedOut)
        }
        Err(mpsc::RecvTimeoutError::Disconnected) => Err("运行线程异常退出".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clean_line_strips_markdown_and_quotes() {
        assert_eq!(clean_line("• **OK**\n\n").unwrap(), "OK");
        assert_eq!(clean_line("\n  feat: add x\nmore").unwrap(), "feat: add x");
        assert_eq!(clean_line("`fix: y`").unwrap(), "fix: y");
        assert_eq!(clean_line("\"feat: z\"").unwrap(), "feat: z");
        assert_eq!(clean_line("“feat: 中文”").unwrap(), "feat: 中文");
        // 只去成对的引号，正文里的不动
        assert_eq!(clean_line("fix: handle 'foo'").unwrap(), "fix: handle 'foo'");
        assert!(clean_line(" \n \n").is_none());
    }

    #[test]
    fn tail_lines_keeps_last_non_empty() {
        assert_eq!(tail_lines("a\n\nb\nc\nd\n", 3), "b\nc\nd");
        assert_eq!(tail_lines("x", 3), "x");
    }

    #[test]
    fn agent_ids_unique() {
        let mut ids: Vec<&str> = AGENTS.iter().map(|a| a.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), AGENTS.len());
    }

    #[test]
    fn build_args_places_model_in_correct_slot() {
        let codex = find("codex").unwrap();
        let codex_args = build_args(codex, Some("gpt-5-mini"));
        assert_eq!(codex_args.first().map(String::as_str), Some("exec"));
        assert_eq!(codex_args.last().map(String::as_str), Some("-"));
        assert!(codex_args.windows(2).any(|w| w == ["--model", "gpt-5-mini"]));

        let kimi = find("kimi").unwrap();
        assert_eq!(build_args(kimi, Some("kimi-k2")), vec!["--model", "kimi-k2", "-p"]);
        assert_eq!(build_args(kimi, None), vec!["-p"]);
        assert_eq!(build_args(kimi, Some("   ")), vec!["-p"]);
    }

    #[test]
    fn parse_model_list_handles_pi_and_opencode_output() {
        let pi_out = "\x1b[1mprovider   model               context\x1b[0m\n--------   -----               -------\nanthropic  claude-haiku-4-5    200k\nopenai     gpt-5-mini          400k\n";
        assert_eq!(
            parse_model_list("pi", pi_out),
            vec!["anthropic/claude-haiku-4-5", "openai/gpt-5-mini"]
        );

        let oc_out = "anthropic/claude-haiku-4-5\nopenai/gpt-5-mini\nanthropic/claude-haiku-4-5\n";
        assert_eq!(
            parse_model_list("opencode", oc_out),
            vec!["anthropic/claude-haiku-4-5", "openai/gpt-5-mini"]
        );
    }

    #[test]
    fn run_agent_via_stdin_and_timeout() {
        // 用 cat / sleep 模拟 Agent：stdin 原样回显、超时被杀
        let echo = AgentSpec {
            id: "t",
            name: "T",
            bin: "cat",
            args_before_model: &[],
            args_after_model: &[],
            model_flag: "--model",
            list_models_args: None,
            suggested_models: &[],
            is_prompt_arg: false,
        };
        let big = format!("feat: hi\n{}", "x".repeat(300_000));
        assert_eq!(run_agent(&echo, None, &big, Duration::from_secs(10)).unwrap(), "feat: hi");
        let slow = AgentSpec {
            id: "s",
            name: "S",
            bin: "sleep",
            args_before_model: &[],
            args_after_model: &[],
            model_flag: "--model",
            list_models_args: None,
            suggested_models: &[],
            is_prompt_arg: true,
        };
        let err = run_agent(&slow, None, "5", Duration::from_millis(300)).unwrap_err();
        assert!(err.contains("没有响应"), "{err}");
    }
}
