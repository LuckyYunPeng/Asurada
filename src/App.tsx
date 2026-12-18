import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Menu } from "@tauri-apps/api/menu";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openPath } from "@tauri-apps/plugin-opener";
import { getVersion } from "@tauri-apps/api/app";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { bootstrapCapture, getCaptureScene } from "./captureMode";
import logoUrl from "./assets/asurada-logo.png";
import { INTRO_STORAGE_KEY } from "./introContent";
import { getMessages, LanguageEnum, readLanguage, setLanguage, useLanguage } from "./i18n";
import { getRowPresentation, type RowKind } from "./rowPresentation";
import {
  DEFAULT_TOGGLE_SHORTCUT_DISPLAY,
  keyboardEventToShortcut,
} from "./shortcutSettings";
import { dismissToast, showToast, TOAST_DURATION_MS, type ToastKind } from "./Toast";
import { Toaster } from "@/components/ui/sonner";
import {
  ChevronDown,
  ChevronLeft,
  ArrowUpDown,
  Check,
  ChevronRight,
  CircleAlert,
  CloudDownload,
  Copy,
  CloudUpload,
  FolderOpen,
  FolderSearch,
  Info,
  Loader2,
  Monitor,
  Moon,
  Plus,
  Power,
  Search,
  Settings,
  Sun,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Popover } from "radix-ui";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ThemeModeEnum, useThemeMode } from "./theme";
import {
  CONFIRM_COMMIT_KEY,
  isConfirmCommitEnabled,
  isPrewarmCommitEnabled,
  PREWARM_COMMIT_KEY,
  PREWARM_INTERVAL_KEY,
  PREWARM_INTERVAL_RANGE,
  readPrewarmInterval,
} from "./commitConfirm";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  CommitPushResult,
  IAgentList,
  IScannedRepo,
  ICommitPushEvent,
  PreflightItem,
  PreflightResult,
  ProjectRowState,
  ProjectView,
  ToggleShortcutInfo,
} from "./types";
import "./App.css";

function summarizeCommitMessage(msg: string): string {
  const line = msg.split("\n")[0]?.trim() ?? msg;
  return line.length > 80 ? `${line.slice(0, 77)}…` : line;
}

// 打开过一次 diff 窗口就算学会了，之后不再提示
const DIFF_HINT_SEEN_KEY = "asurada.diffHintSeen";
// 成功提交过一次就知道「一键会推送」了，顶部提示不再常驻
const COMMIT_HINT_SEEN_KEY = "asurada.commitHintSeen";

function readIntroComplete(): boolean {
  try {
    return localStorage.getItem(INTRO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** 以 logo 为中心的插画：虚线光环慢转 + logo 悬浮 + 可选角标 */
function LogoHero({ badge }: { badge?: "+" | "!" }) {
  return (
    <div className="logo-idle" aria-hidden>
      <span className="logo-idle-ring" />
      <img src={logoUrl} alt="" />
      {badge ? (
        <span className={`logo-idle-badge${badge === "!" ? " is-warn" : ""}`}>
          {badge}
        </span>
      ) : null}
    </div>
  );
}

/** 引导 / 环境检查 / 空态共用的标题与正文样式 */
const HEADING_CLASS = "mb-1.5 text-[15px] font-semibold text-(--ink-strong)";
const LEAD_CLASS = "mb-3.5 text-center leading-normal text-(--ink-2)";

/** 设置列表的一行 */
const SETTINGS_ROW_CLASS =
  "flex min-h-11 w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-(--ink-2) transition-colors duration-150 hover:bg-accent/80 disabled:hover:bg-transparent";

function SettingsShortcutRow({
  active,
  initialDisplay,
  skipInvoke,
  onToast,
  onRecordingChange,
}: {
  active: boolean;
  initialDisplay?: string;
  skipInvoke?: boolean;
  onToast: (toast: { title: string; message: string; kind: ToastKind }) => void;
  onRecordingChange: (recording: boolean) => void;
}) {
  const [display, setDisplay] = useState(
    initialDisplay ?? DEFAULT_TOGGLE_SHORTCUT_DISPLAY,
  );
  const [recording, setRecording] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    onRecordingChange(recording);
  }, [recording, onRecordingChange]);

  useEffect(() => {
    if (!active || skipInvoke || !isTauri) {
      return;
    }
    void invoke<ToggleShortcutInfo>("get_toggle_shortcut")
      .then((info) => setDisplay(info.display))
      .catch(() => {});
  }, [active, skipInvoke]);

  useEffect(() => {
    if (!recording) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setRecording(false);
        return;
      }
      const shortcut = keyboardEventToShortcut(event);
      if (!shortcut) {
        return;
      }
      if (skipInvoke || !isTauri) {
        setDisplay("⌥⌘K");
        setRecording(false);
        return;
      }
      void invoke<ToggleShortcutInfo>("set_toggle_shortcut", { shortcut })
        .then((info) => {
          setDisplay(info.display);
          setRecording(false);
        })
        .catch((e) => {
          onToast({
            title: t.shortcutUnavailable,
            message: String(e),
            kind: "err",
          });
          setRecording(false);
        });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recording, skipInvoke, onToast, t]);

  return (
    <button
      type="button"
      className={SETTINGS_ROW_CLASS}
      onClick={() => setRecording(true)}
      disabled={recording}
    >
      <span>{t.toggleShortcut}</span>
      <Kbd
        className={
          recording
            ? "h-6 border border-dashed border-border bg-transparent px-2 font-normal"
            : "h-6 bg-accent px-2 font-mono font-semibold text-accent-foreground"
        }
      >
        {recording ? t.pressNewShortcut : display}
      </Kbd>
    </button>
  );
}

interface IDiffWindowSize {
  width: number;
  height: number;
}

const DIFF_WINDOW_PRESETS: IDiffWindowSize[] = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1680, height: 1050 },
  { width: 1920, height: 1200 },
];

/** diff 窗口默认尺寸；用户拖拽窗口后后端会自动记下，这里显示的就是最新值 */
function SettingsDiffSizeRow({ active, skipInvoke }: { active: boolean; skipInvoke?: boolean }) {
  const [size, setSize] = useState<IDiffWindowSize>({ width: 1680, height: 1050 });
  const { t } = useLanguage();

  useEffect(() => {
    if (!active || skipInvoke || !isTauri) {
      return;
    }
    void invoke<IDiffWindowSize>("get_diff_window_size")
      .then(setSize)
      .catch((e) => console.error("读取 diff 窗口尺寸失败", e));
  }, [active, skipInvoke]);

  async function onChangeSize(value: string) {
    const [width, height] = value.split("x").map(Number);
    setSize({ width, height });
    if (skipInvoke || !isTauri) {
      return;
    }
    try {
      setSize(await invoke<IDiffWindowSize>("set_diff_window_size", { width, height }));
    } catch (e) {
      console.error("设置 diff 窗口尺寸失败", e);
    }
  }

  const value = `${size.width}x${size.height}`;
  const isPreset = DIFF_WINDOW_PRESETS.some((p) => `${p.width}x${p.height}` === value);

  return (
    <div className={SETTINGS_ROW_CLASS}>
      <span>{t.diffWindowSize}</span>
      <Select value={value} onValueChange={(v) => void onChangeSize(v)}>
        <SelectTrigger size="sm" className="min-w-32 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="end">
          {/* 拖拽出来的非预设尺寸也要能显示 */}
          {isPreset ? null : (
            <SelectItem value={value}>
              {size.width} × {size.height}
              {t.customSize}
            </SelectItem>
          )}
          {DIFF_WINDOW_PRESETS.map((p) => (
            <SelectItem key={`${p.width}x${p.height}`} value={`${p.width}x${p.height}`}>
              {p.width} × {p.height}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

enum ProjectSortEnum {
  Updated = "updated",
  Dirty = "dirty",
  Name = "name",
  Added = "added",
}

const PROJECT_SORT_KEY = "asurada.projectSort";

function readProjectSort(): ProjectSortEnum {
  const stored = localStorage.getItem(PROJECT_SORT_KEY) as ProjectSortEnum | null;
  return stored && Object.values(ProjectSortEnum).includes(stored)
    ? stored
    : ProjectSortEnum.Updated;
}

/** 按排序方式排出项目 id 顺序；「添加顺序」就是后端返回的顺序 */
function sortProjectIds(rows: ProjectRowState[], sort: ProjectSortEnum) {
  const byUpdated = (a: ProjectRowState, b: ProjectRowState) =>
    (b.project.updatedAt ?? 0) - (a.project.updatedAt ?? 0);
  const compare = {
    [ProjectSortEnum.Updated]: byUpdated,
    [ProjectSortEnum.Dirty]: (a: ProjectRowState, b: ProjectRowState) =>
      Number(a.project.gitClean) - Number(b.project.gitClean) || byUpdated(a, b),
    [ProjectSortEnum.Name]: (a: ProjectRowState, b: ProjectRowState) =>
      a.project.displayName.localeCompare(b.project.displayName),
    [ProjectSortEnum.Added]: () => 0,
  }[sort];
  return [...rows].sort(compare).map((r) => r.project.id);
}

/** 设置里的一组：小标题 + 卡片 */
function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 px-1.5 text-[11px] font-medium tracking-wide text-muted-foreground">{title}</h3>
      <div className="glass-card flex flex-col gap-0.5 rounded-2xl border p-1.5">{children}</div>
    </section>
  );
}

/** 项目列表顶部：左边项目数，右边排序方式 */
function ProjectListBar({
  count,
  sort,
  onChangeSort,
}: {
  count: number;
  sort: ProjectSortEnum;
  onChangeSort: (sort: ProjectSortEnum) => void;
}) {
  const { t } = useLanguage();
  const options = [
    { value: ProjectSortEnum.Updated, label: t.sortUpdated },
    { value: ProjectSortEnum.Dirty, label: t.sortDirty },
    { value: ProjectSortEnum.Name, label: t.sortName },
    { value: ProjectSortEnum.Added, label: t.sortAdded },
  ];

  return (
    <div className="-mt-1 mb-2.5 flex items-center justify-between px-1 text-xs text-muted-foreground">
      <span>{t.projectCount(count)}</span>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="xs" className="-mr-1.5 text-xs text-muted-foreground" aria-label={t.projectSort}>
            <ArrowUpDown />
            {options.find((o) => o.value === sort)?.label}
          </Button>
        </DropdownMenuTrigger>
        {/* 关闭后不把焦点还给按钮，否则焦点环会被滚动区裁掉一截 */}
        <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DropdownMenuRadioGroup value={sort} onValueChange={(v) => onChangeSort(v as ProjectSortEnum)}>
            {options.map((o) => (
              <DropdownMenuRadioItem key={o.value} value={o.value}>
                {o.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** 选生成提交信息的 Agent；只列本机已安装的。onChange 后由调用方决定是否重新检查 */
function AgentSelect({
  list,
  onChange,
}: {
  list: IAgentList;
  onChange: (id: string) => void;
}) {
  const { t } = useLanguage();
  return (
    <Select value={list.current ?? ""} onValueChange={onChange}>
      <SelectTrigger size="sm" className="min-w-32 text-xs" aria-label={t.agentTip}>
        <SelectValue placeholder={t.agentNone} />
      </SelectTrigger>
      <SelectContent position="popper" align="end">
        {list.agents
          .filter((a) => a.isInstalled)
          .map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {a.name}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
}

async function fetchAgents() {
  return invoke<IAgentList>("list_agents");
}

async function saveAgent(id: string) {
  await invoke("set_agent", { id });
}

async function saveAgentModel(id: string, model: string | null) {
  await invoke("set_agent_model", { id, model });
}

function ModelPicker({
  models, savedModel, isLoading, isCustomEditing, onSelect, onCustom,
}: {
  models: string[];
  savedModel: string;
  isLoading: boolean;
  isCustomEditing: boolean;
  onSelect: (model: string | null) => void;
  onCustom: () => void;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const firstMatchRef = useRef<HTMLButtonElement>(null);
  const terms = query.toLowerCase().trim().split(/\s+/);
  const options = savedModel && !models.includes(savedModel) ? [savedModel, ...models] : models;
  const matches = options.filter((model) => terms.every((term) => model.toLowerCase().includes(term)));

  return (
    <Popover.Root onOpenChange={() => setQuery("")}>
      <Popover.Trigger
        aria-label={t.model}
        className="flex h-7 max-w-[186px] min-w-36 items-center justify-between gap-1.5 rounded-lg border border-input pr-2 pl-2.5 text-xs dark:bg-input/30"
      >
        <span className="truncate">{isCustomEditing ? t.modelCustom : savedModel || t.modelDefault}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={4}
          collisionPadding={6}
          aria-label={t.model}
          className="z-50 flex max-h-[min(16rem,var(--radix-popover-content-available-height))] w-[260px] flex-col rounded-lg border bg-popover p-1 text-xs text-popover-foreground shadow-md"
          onEscapeKeyDown={(event) => event.stopPropagation()}
          onCloseAutoFocus={(event) => {
            if (isCustomEditing) {
              event.preventDefault();
            }
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
              return;
            }
            event.preventDefault();
            const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("input, button"));
            const index = items.indexOf(event.target as HTMLElement);
            items[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
          }}
        >
          <label className="flex h-8 shrink-0 items-center gap-2 border-b px-2">
            <Search className="size-3.5 text-muted-foreground" />
            <input
              className="min-w-0 flex-1 bg-transparent outline-none"
              aria-label={t.searchModels}
              placeholder={t.searchModels}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing && query.trim()) {
                  firstMatchRef.current?.click();
                }
              }}
            />
          </label>
          <div key={query} className="min-h-0 overflow-y-auto">
            {!query.trim() ? (
              <Popover.Close className="model-option" onClick={() => onSelect(null)}>
                {t.modelDefault}
                {!savedModel && !isCustomEditing ? <Check className="size-3.5" /> : null}
              </Popover.Close>
            ) : null}
            {matches.map((model, index) => (
              <Popover.Close
                key={model}
                ref={index === 0 ? firstMatchRef : undefined}
                className="model-option"
                onClick={() => onSelect(model)}
              >
                <span className="text-left break-all">{model}</span>
                {savedModel === model && !isCustomEditing ? <Check className="size-3.5 shrink-0" /> : null}
              </Popover.Close>
            ))}
            {isLoading ? (
              <div className="flex items-center gap-1.5 px-2 py-1.5 text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                {t.loading}
              </div>
            ) : query.trim() && !matches.length ? (
              <div role="status" className="px-2 py-1.5 text-muted-foreground">{t.noMatchingModels}</div>
            ) : null}
          </div>
          <Popover.Close className="model-option shrink-0 border-t" onClick={onCustom}>
            {t.modelCustom}
          </Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SettingsAgentRow({ active, skipInvoke }: { active: boolean; skipInvoke?: boolean }) {
  const [list, setList] = useState<IAgentList | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [isCustomEditing, setIsCustomEditing] = useState(false);
  const [customDraft, setCustomDraft] = useState("");
  const [isTesting, setIsTesting] = useState(false);
  const customInputRef = useRef<HTMLInputElement>(null);
  const { t } = useLanguage();

  const currentAgent = list?.current ?? null;
  const savedModel = currentAgent ? (list?.models?.[currentAgent] ?? "") : "";

  useEffect(() => {
    if (!active || skipInvoke || !isTauri) {
      return;
    }
    fetchAgents()
      .then(setList)
      .catch((e) => console.error("读取 Agent 列表失败", e));
  }, [active, skipInvoke]);

  // 切换 Agent 或打开设置时，后台拉取该 Agent 的可用/推荐模型
  useEffect(() => {
    if (!active || !currentAgent || skipInvoke || !isTauri) {
      setAvailableModels([]);
      setIsLoadingModels(false);
      return;
    }
    let cancelled = false;
    setIsLoadingModels(true);
    setAvailableModels([]);
    void invoke<string[]>("list_agent_models", { id: currentAgent })
      .then((models) => {
        if (!cancelled) {
          setAvailableModels(models);
        }
      })
      .catch((e) => console.error("读取模型列表失败", e))
      .finally(() => {
        if (!cancelled) {
          setIsLoadingModels(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [active, currentAgent, skipInvoke]);

  // 切换 Agent 时同步自定义输入框草稿，收起编辑态
  useEffect(() => {
    setCustomDraft(savedModel);
    setIsCustomEditing(false);
  }, [currentAgent, savedModel]);

  useEffect(() => {
    if (isCustomEditing) {
      customInputRef.current?.focus();
    }
  }, [isCustomEditing]);

  async function onChangeAgent(id: string) {
    try {
      await saveAgent(id);
      setList((prev) => (prev ? { ...prev, current: id } : prev));
    } catch (e) {
      console.error("保存 Agent 失败", e);
      showToast("err", t.agentFailed, String(e));
    }
  }

  async function commitModel(nextModel: string | null) {
    if (!currentAgent) {
      return;
    }
    const normalized = nextModel?.trim() || null;
    try {
      await saveAgentModel(currentAgent, normalized);
      setList((prev) => {
        if (!prev) {
          return prev;
        }
        const nextModels = { ...prev.models };
        if (normalized) {
          nextModels[currentAgent] = normalized;
        } else {
          delete nextModels[currentAgent];
        }
        return { ...prev, models: nextModels };
      });
      setIsCustomEditing(false);
    } catch (e) {
      console.error("保存模型失败", e);
      showToast("err", t.modelSaveFailed, String(e));
    }
  }

  async function onTestAgent() {
    if (!currentAgent) {
      return;
    }
    const effectiveModel = isCustomEditing ? customDraft.trim() : savedModel;
    if (isCustomEditing && effectiveModel !== savedModel) {
      await commitModel(effectiveModel || null);
    }
    const agentName = list?.agents.find((a) => a.id === currentAgent)?.name ?? currentAgent;
    const label = effectiveModel ? `${agentName} (${effectiveModel})` : agentName;
    setIsTesting(true);
    try {
      await invoke("test_agent", {
        id: currentAgent,
        model: effectiveModel || null,
      });
      showToast("ok", t.agentOk(label));
    } catch (e) {
      console.error("测试 Agent 失败", e);
      showToast("err", t.agentFailed, String(e));
    }
    setIsTesting(false);
  }

  return (
    <>
      <div className={SETTINGS_ROW_CLASS}>
        <span>{t.agent}</span>
        <div className="flex items-center gap-1.5">
          {list ? <AgentSelect list={list} onChange={(id) => void onChangeAgent(id)} /> : null}
          <Button
            variant="outline"
            size="sm"
            className="text-xs"
            disabled={!currentAgent || isTesting}
            onClick={() => void onTestAgent()}
          >
            {isTesting ? <Loader2 className="animate-spin" /> : null}
            {t.testAgent}
          </Button>
        </div>
      </div>
      {currentAgent ? (
        <div className="flex flex-col gap-1.5 px-3 py-2 text-(--ink-2)">
          <div className="flex items-center justify-between gap-2.5">
            <span className="flex items-center gap-1">
              {t.model}
              <Tooltip>
                <TooltipTrigger asChild>
                  <CircleAlert className="size-3.5 text-(--ink-3)" aria-label={t.modelTip} />
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-[260px] whitespace-pre-wrap">
                  {t.modelTip}
                </TooltipContent>
              </Tooltip>
            </span>
            <ModelPicker
              key={currentAgent}
              models={availableModels}
              savedModel={savedModel}
              isLoading={isLoadingModels}
              isCustomEditing={isCustomEditing}
              onSelect={commitModel}
              onCustom={() => {
                setCustomDraft(savedModel);
                setIsCustomEditing(true);
              }}
            />
          </div>
          {isCustomEditing ? (
            <div className="flex items-center gap-1.5">
              <div className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-(--hairline) bg-(--glass-inset-bg) px-2.5 focus-within:border-ring focus-within:bg-(--surface) focus-within:ring-2 focus-within:ring-ring/35">
                <input
                  ref={customInputRef}
                  className="min-w-0 flex-1 bg-transparent font-mono text-xs text-foreground outline-none placeholder:font-sans placeholder:text-muted-foreground/80"
                  placeholder={t.modelPlaceholder}
                  value={customDraft}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void commitModel(customDraft);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      setCustomDraft(savedModel);
                      setIsCustomEditing(false);
                    }
                  }}
                />
                {customDraft ? (
                  <button
                    type="button"
                    className="grid size-4 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                    aria-label={t.clearSearch}
                    onClick={() => setCustomDraft("")}
                  >
                    <X className="size-3" />
                  </button>
                ) : null}
              </div>
              <Button
                size="sm"
                className="h-8 text-xs"
                onClick={() => void commitModel(customDraft)}
              >
                {t.done}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function SettingsAutostartRow({ skipInvoke }: { skipInvoke?: boolean }) {
  const [isEnabled, setIsEnabled] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    if (skipInvoke || !isTauri) {
      return;
    }
    void invoke<boolean>("plugin:autostart|is_enabled")
      .then(setIsEnabled)
      .catch((e) => console.error("读取开机启动状态失败", e));
  }, [skipInvoke]);

  async function onToggleAutostart() {
    const next = !isEnabled;
    setIsEnabled(next);
    if (skipInvoke || !isTauri) {
      return;
    }
    try {
      await invoke(next ? "plugin:autostart|enable" : "plugin:autostart|disable");
    } catch (e) {
      console.error("设置开机启动失败", e);
      setIsEnabled(!next);
    }
  }

  return (
    <label className={`${SETTINGS_ROW_CLASS} cursor-pointer`}>
      <span>{t.launchAtLogin}</span>
      <Switch checked={isEnabled} onCheckedChange={() => void onToggleAutostart()} />
    </label>
  );
}

function SettingsConfirmCommitRow() {
  const [isEnabled, setIsEnabled] = useState(isConfirmCommitEnabled);
  const { t } = useLanguage();

  function onToggleConfirmCommit() {
    localStorage.setItem(CONFIRM_COMMIT_KEY, isEnabled ? "0" : "1");
    setIsEnabled(!isEnabled);
  }

  return (
    <label className={`${SETTINGS_ROW_CLASS} cursor-pointer`}>
      <span>{t.confirmBeforeCommit}</span>
      <Switch checked={isEnabled} onCheckedChange={onToggleConfirmCommit} />
    </label>
  );
}

function SettingsPrewarmCommitRow() {
  const [isEnabled, setIsEnabled] = useState(isPrewarmCommitEnabled);
  const [intervalSeconds, setIntervalSeconds] = useState(readPrewarmInterval);
  const { t } = useLanguage();

  function onTogglePrewarmCommit() {
    localStorage.setItem(PREWARM_COMMIT_KEY, isEnabled ? "0" : "1");
    setIsEnabled(!isEnabled);
  }

  function onChangePrewarmInterval([seconds]: number[]) {
    localStorage.setItem(PREWARM_INTERVAL_KEY, String(seconds));
    setIntervalSeconds(seconds);
  }

  return (
    <>
      <label className={`${SETTINGS_ROW_CLASS} cursor-pointer`}>
        <span className="flex items-center gap-1">
          {t.prewarmCommitMessage}
          <Tooltip>
            <TooltipTrigger asChild>
              <CircleAlert className="size-3.5 text-(--ink-3)" aria-label={t.prewarmCommitMessageTip} />
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-[260px] whitespace-pre-wrap">
              {t.prewarmCommitMessageTip}
            </TooltipContent>
          </Tooltip>
        </span>
        <Switch checked={isEnabled} onCheckedChange={onTogglePrewarmCommit} />
      </label>
      {isEnabled ? (
        <div className={SETTINGS_ROW_CLASS}>
          <span className="flex-none">{t.prewarmInterval}</span>
          <Slider
            className="max-w-[140px]"
            min={PREWARM_INTERVAL_RANGE.min}
            max={PREWARM_INTERVAL_RANGE.max}
            step={PREWARM_INTERVAL_RANGE.step}
            value={[intervalSeconds]}
            onValueChange={onChangePrewarmInterval}
            aria-label={t.prewarmInterval}
          />
          <span className="w-11 flex-none text-right tabular-nums">
            {t.seconds(intervalSeconds)}
          </span>
        </div>
      ) : null}
    </>
  );
}

/** 设置里的版本行：显示当前版本，点「检查更新」查 GitHub Release；有新版本时变成「更新到 x.y.z」，点了下载安装并重启 */
function SettingsUpdateRow({
  skipInvoke,
  pendingUpdate,
  onFoundUpdate,
}: {
  skipInvoke?: boolean;
  pendingUpdate: Update | null;
  onFoundUpdate: (update: Update | null) => void;
}) {
  const [version, setVersion] = useState("");
  const [status, setStatus] = useState<"idle" | "checking" | "latest" | "installing" | "checkError" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const { t } = useLanguage();

  useEffect(() => {
    if (skipInvoke || !isTauri) {
      return;
    }
    void getVersion()
      .then(setVersion)
      .catch((e) => console.error("读取版本号失败", e));
  }, [skipInvoke]);

  async function onCheckUpdate() {
    setStatus("checking");
    try {
      const update = await check();
      onFoundUpdate(update);
      setStatus(update ? "idle" : "latest");
    } catch (e) {
      console.error("检查更新失败", e);
      setStatus("checkError");
    }
  }

  async function onInstallUpdate() {
    if (!pendingUpdate) {
      return;
    }
    setStatus("installing");
    let total = 0;
    let downloaded = 0;
    try {
      await pendingUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setProgress(total ? Math.round((downloaded / total) * 100) : 0);
        }
      });
      await relaunch();
    } catch (e) {
      console.error("安装更新失败", e);
      setStatus("error");
    }
  }

  const statusText = {
    idle: "",
    checking: t.updateChecking,
    latest: t.updateLatest,
    installing: t.updateDownloading(progress),
    checkError: t.updateCheckError,
    error: t.updateInstallError,
  }[status];

  return (
    <div className={SETTINGS_ROW_CLASS}>
      <span>
        {t.version} <span className="font-mono">{version || "—"}</span>
        {statusText ? <span className="ml-2 text-xs text-muted-foreground">{statusText}</span> : null}
      </span>
      {pendingUpdate ? (
        <Button size="sm" disabled={status === "installing"} onClick={() => void onInstallUpdate()}>
          {status === "installing" ? <Loader2 className="animate-spin" /> : null}
          {t.updateTo(pendingUpdate.version)}
        </Button>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          disabled={status === "checking"}
          onClick={() => void onCheckUpdate()}
        >
          {t.checkUpdate}
        </Button>
      )}
    </div>
  );
}

const THEME_OPTIONS = [
  { value: ThemeModeEnum.Light, labelKey: "themeLight", icon: Sun },
  { value: ThemeModeEnum.Dark, labelKey: "themeDark", icon: Moon },
  { value: ThemeModeEnum.System, labelKey: "themeSystem", icon: Monitor },
] as const;

function SettingsThemeRow() {
  const { mode, onChangeThemeMode } = useThemeMode();
  const { t } = useLanguage();

  return (
    <div className={SETTINGS_ROW_CLASS}>
      <span>{t.appearance}</span>
      <ToggleGroup
        type="single"
        size="sm"
        variant="outline"
        spacing={0}
        value={mode}
        aria-label={t.appearance}
        onValueChange={(v) => {
          if (v) {
            onChangeThemeMode(v as ThemeModeEnum);
          }
        }}
      >
        {THEME_OPTIONS.map((o) => (
          <ToggleGroupItem
            key={o.value}
            value={o.value}
            className="px-2.5"
            aria-label={t[o.labelKey]}
            title={t[o.labelKey]}
          >
            <o.icon />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

const LANGUAGE_OPTIONS = [
  { value: LanguageEnum.Zh, label: "中文" },
  { value: LanguageEnum.En, label: "English" },
];

/** 界面语言，同时决定生成提交信息用的语言 */
function SettingsLanguageRow() {
  const { language, t } = useLanguage();

  return (
    <div className={SETTINGS_ROW_CLASS}>
      <span>{t.language}</span>
      <ToggleGroup
        type="single"
        size="sm"
        variant="outline"
        spacing={0}
        value={language}
        aria-label={t.language}
        onValueChange={(v) => {
          if (v) {
            setLanguage(v as LanguageEnum);
          }
        }}
      >
        {LANGUAGE_OPTIONS.map((o) => (
          <ToggleGroupItem key={o.value} value={o.value} className="px-2.5 text-xs">
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

const captureScene = getCaptureScene();
const captureBoot = captureScene ? bootstrapCapture(captureScene) : null;
const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function App() {
  // 常驻：跟随系统切换、接收 diff 窗口里改的主题
  useThemeMode();
  const { t } = useLanguage();
  const [panelOpen, setPanelOpen] = useState(
    () => captureBoot?.panelOpen ?? true,
  );
  const [introComplete, setIntroComplete] = useState(
    () => captureBoot?.introComplete ?? readIntroComplete(),
  );
  const [introStep, setIntroStep] = useState(() => {
    if (captureBoot) return captureBoot.introStep;
    return readIntroComplete() ? -1 : 0;
  });
  const [settingsOpen, setSettingsOpen] = useState(
    () => captureBoot?.settingsOpen ?? false,
  );
  const shortcutRecordingRef = useRef(false);
  const handleShortcutRecordingChange = useCallback((recording: boolean) => {
    shortcutRecordingRef.current = recording;
  }, []);
  const [rows, setRows] = useState<ProjectRowState[]>(
    () => captureBoot?.rows ?? [],
  );
  const [loading, setLoading] = useState(() => captureBoot?.loading ?? true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preflight, setPreflight] = useState<PreflightResult | null>(
    () => captureBoot?.preflight ?? null,
  );
  const [preflightLoading, setPreflightLoading] = useState(
    () => captureBoot?.preflightLoading ?? false,
  );
  const [toast, setToast] = useState<{
    title: string;
    message: string;
    kind: ToastKind;
  } | null>(() => captureBoot?.toast ?? null);
  const cloudRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const bodyInnerRef = useRef<HTMLDivElement>(null);
  const [bodyHeight, setBodyHeight] = useState<number | null>(null);
  const [isBodyScrollable, setIsBodyScrollable] = useState(false);
  const [rowOrder, setRowOrder] = useState<string[]>([]);
  const [projectSort, setProjectSort] = useState(readProjectSort);
  const [projectQuery, setProjectQuery] = useState("");
  // 重复添加时闪烁高亮的已有项目
  const [flashId, setFlashId] = useState<string | null>(null);
  // 启动后首次拿到列表也排一次
  const [isOrderPending, setIsOrderPending] = useState(true);
  const [isDiffHintSeen, setIsDiffHintSeen] = useState(
    () => localStorage.getItem(DIFF_HINT_SEEN_KEY) === "1",
  );
  const [isCommitHintSeen, setIsCommitHintSeen] = useState(
    () => localStorage.getItem(COMMIT_HINT_SEEN_KEY) === "1",
  );
  const [cloudBand, setCloudBand] = useState(0);
  const [isPanelClosing, setIsPanelClosing] = useState(false);
  const [isTagHot, setIsTagHot] = useState(false);
  const [isTagDragging, setIsTagDragging] = useState(false);
  const [isPanelFromBottom, setIsPanelFromBottom] = useState(false);
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  const isPickingRef = useRef(false);
  const isClosingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);

  const cancelPendingCollapse = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (isClosingRef.current) {
      isClosingRef.current = false;
      setIsPanelClosing(false);
    }
  }, []);

  // 先播放收起动画，结束后再缩窗；Tauri 下由原生窗口同步驱动毛玻璃与内容的滑出/淡出
  const onCollapsePanel = useCallback(() => {
    if (!panelOpenRef.current || isPickingRef.current || isClosingRef.current) {
      return;
    }
    isClosingRef.current = true;
    setIsPanelClosing(true);
    const useNativeAnim = isTauri && !captureBoot;
    if (useNativeAnim) {
      void invoke("animate_panel_close").catch(() => {});
    }
    closeTimerRef.current = window.setTimeout(
      () => {
        closeTimerRef.current = null;
        isClosingRef.current = false;
        setPanelOpen(false);
        setIsPanelClosing(false);
      },
      useNativeAnim ? 175 : 220,
    );
  }, []);

  // 先把壳窗拉到展开尺寸，再挂上面板。否则面板会在收起态的矮窗口里排一次，高度被 100vh 压住，窗变大后再撑开。
  const onExpandPanel = useCallback(() => {
    cancelPendingCollapse();
    if (panelOpenRef.current) {
      return;
    }
    const show = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setPanelOpen(true));
      });
    };
    if (!isTauri) {
      setPanelOpen(true);
      return;
    }
    void invoke("sync_dock_geometry", { expanded: true }).then(show, show);
  }, [cancelPendingCollapse]);

  // 展开时 Rust 先把窗口设成透明再移动，面板画出来后再显示，避免入口跟着窗口往上跳
  useEffect(() => {
    if (!panelOpen || !isTauri || captureBoot) {
      return;
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        invoke("reveal_dock").catch((error) => {
          console.error("显示面板失败", error);
        });
      });
    });
  }, [panelOpen]);

  const [isCheckOpen, setIsCheckOpen] = useState(false);
  const envReady = preflight?.ready === true;
  const inIntro = introStep >= 0;
  const inMain = introComplete && !inIntro && envReady && !preflightLoading;
  const isEnvFailed =
    introComplete && !inIntro && !preflightLoading && preflight?.ready === false;

  const hasUnreadFailure = useMemo(
    () => rows.some((r) => r.uiState === "failure"),
    [rows],
  );
  const isAnyDirty = rows.some((r) => !r.project.gitClean);
  const isAnyRunning = rows.some((r) => r.uiState === "running");

  const refreshList = useCallback(async () => {
    if (captureBoot?.skipInvoke) {
      setLoading(false);
      return;
    }
    setLoadError(null);
    try {
      const projects = await invoke<ProjectView[]>("list_projects");
      setRows((prev) => {
        const prevById = new Map(prev.map((r) => [r.project.id, r]));
        return projects.map((project) => {
          const old = prevById.get(project.id);
          if (old && old.uiState === "running") {
            return { ...old, project };
          }
          if (old && (old.uiState === "success" || old.uiState === "failure")) {
            return { ...old, project };
          }
          return { project, uiState: "idle" as const };
        });
      });
    } catch (e) {
      setLoadError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (captureBoot) return;
    if (introComplete) {
      void refreshList();
    }
  }, [introComplete, refreshList]);

  useEffect(() => {
    if (captureBoot || !panelOpen || !inMain) {
      return;
    }
    void refreshList().then(() => setIsOrderPending(true));
  }, [panelOpen, inMain, refreshList]);

  // 只在展开面板（及启动、改排序方式）时排一次；之后刷新、提交不再换位置，免得行在手下跳动
  useEffect(() => {
    // 列表还没加载时先等着，否则会拿空列表把这次排序用掉
    if (!isOrderPending || rows.length === 0) {
      return;
    }
    setIsOrderPending(false);
    setRowOrder(sortProjectIds(rows, projectSort));
  }, [isOrderPending, rows, projectSort]);

  function onChangeProjectSort(sort: ProjectSortEnum) {
    localStorage.setItem(PROJECT_SORT_KEY, sort);
    setProjectSort(sort);
    setIsOrderPending(true);
  }

  // 收起时定时刷新，让 Tag 上的待提交圆点跟上外部改动；展开时已由上面的 effect 刷新
  useEffect(() => {
    if (captureBoot || panelOpen || !introComplete) {
      return;
    }
    const timer = window.setInterval(() => {
      void refreshList();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [panelOpen, introComplete, refreshList]);

  // 后台预生成提交信息：后端只在改动连续两次不变时生成，没有改动不生成。
  // 每轮现读设置里的间隔，改了下一轮生效
  useEffect(() => {
    if (captureBoot || !inMain) {
      return;
    }
    let timer = 0;
    function schedule() {
      timer = window.setTimeout(() => {
        if (isPrewarmCommitEnabled()) {
          invoke("prewarm_commit_messages", { language: readLanguage() }).catch((e) =>
            console.error("预生成提交信息失败", e),
          );
        }
        schedule();
      }, readPrewarmInterval() * 1000);
    }
    schedule();
    return () => window.clearTimeout(timer);
  }, [inMain]);

  const runPreflight = useCallback(async () => {
    if (captureBoot?.skipInvoke) return;
    setPreflightLoading(true);
    try {
      const result = await invoke<PreflightResult>("preflight");
      setPreflight(result);
      if (result.ready) {
        setIsCheckOpen(false);
      }
    } catch (e) {
      setPreflight({
        ready: false,
        checks: [],
        summary: String(e),
      });
    } finally {
      setPreflightLoading(false);
    }
  }, []);

  // 引导结束后：没亲自选过 Agent 的先选，选好再做环境检查
  const [agentPickList, setAgentPickList] = useState<IAgentList | null>(null);
  const loadAgentPick = useCallback(async () => {
    try {
      const list = await fetchAgents();
      if (list.isChosen) {
        setAgentPickList(null);
        void runPreflight();
      } else {
        setAgentPickList(list);
      }
    } catch (e) {
      console.error("读取 Agent 列表失败", e);
      // 读不到列表就照常检查，检查失败页里也能换 Agent
      void runPreflight();
    }
  }, [runPreflight]);

  // 环境初始化只在首次进入时跑一次；之后从设置重看引导退出时不再重复走选 Agent / 环境检查
  const hasInitEnvRef = useRef(false);
  useEffect(() => {
    if (captureBoot) return;
    if (introComplete && !inIntro && !hasInitEnvRef.current) {
      hasInitEnvRef.current = true;
      void loadAgentPick();
    }
  }, [introComplete, inIntro, loadAgentPick]);

  async function onConfirmAgent(id: string) {
    try {
      await saveAgent(id);
      setAgentPickList(null);
      void runPreflight();
    } catch (e) {
      console.error("保存 Agent 失败", e);
      showToast("err", t.agentFailed, String(e));
    }
  }

  // 启动后静默检查一次更新：有新版本只提示，不自动安装（会重启，可能打断正在进行的提交）
  const [pendingUpdate, setPendingUpdate] = useState<Update | null>(null);
  useEffect(() => {
    if (captureBoot || !isTauri) {
      return;
    }
    void check()
      .then((update) => {
        if (update) {
          setPendingUpdate(update);
          setToast({
            title: getMessages().newVersion(update.version),
            message: getMessages().openSettingsToUpdate,
            kind: "info",
          });
        }
      })
      // 离线、还没发过 Release 时都会失败，不打扰用户
      .catch((e) => console.error("检查更新失败", e));
  }, []);

  useEffect(() => {
    if (captureBoot || !isTauri) return;

    let unlistenPanel: (() => void) | undefined;

    void (async () => {
      unlistenPanel = await listen<boolean>("set-panel-open", (event) => {
        if (event.payload) {
          cancelPendingCollapse();
          if (panelOpenRef.current) {
            // 收起动画没播完就再次展开，直接调用 reveal_dock 丝滑弹回
            invoke("reveal_dock").catch((error) => {
              console.error("显示面板失败", error);
            });
            return;
          }
          requestAnimationFrame(() => {
            requestAnimationFrame(() => setPanelOpen(true));
          });
          // 兜底：若展开过程出现异常时序，确保窗口不会一直透明
          window.setTimeout(() => {
            invoke("reveal_dock").catch((error) => {
              console.error("显示面板失败", error);
            });
          }, 300);
        } else {
          onCollapsePanel();
        }
      });
    })();

    return () => {
      unlistenPanel?.();
    };
  }, [cancelPendingCollapse, onCollapsePanel]);

  const onCommitPushEvent = useCallback(async (event: ICommitPushEvent) => {
    const { id, phase, result } = event;
    if (phase === "running") {
      setRows((prev) =>
        prev.map((r) => (r.project.id === id ? { ...r, uiState: "running" } : r)),
      );
      return;
    }
    let refreshed: ProjectView | null = null;
    try {
      refreshed = await invoke<ProjectView>("refresh_project_status", { id });
    } catch (e) {
      console.error("刷新项目状态失败", e);
    }
    const isSuccess = !!(result?.success && result.commitMessage);
    if (isSuccess) {
      localStorage.setItem(COMMIT_HINT_SEEN_KEY, "1");
      setIsCommitHintSeen(true);
    }
    const t = getMessages();
    const message = isSuccess
      ? summarizeCommitMessage(result?.commitMessage ?? "")
      : (result?.error ?? t.commitFailed);
    setToast(
      isSuccess
        ? { title: t.pushed, message, kind: "ok" }
        : { title: result?.commitMessage ? t.pushFailed : t.failed, message, kind: "err" },
    );
    setRows((prev) =>
      prev.map((r) =>
        r.project.id === id
          ? {
              project: refreshed ?? r.project,
              uiState: isSuccess ? "success" : "failure",
              resultSummary: result?.commitMessage
                ? `${isSuccess ? t.pushed : t.pushFailed} · ${message}`
                : message,
            }
          : r,
      ),
    );
    if (isSuccess) {
      // 成功绿色只短暂提示，之后回到普通灰色
      setTimeout(() => {
        setRows((prev) =>
          prev.map((r) =>
            r.project.id === id && r.uiState === "success"
              ? { project: r.project, uiState: "idle" }
              : r,
          ),
        );
      }, 3000);
    }
  }, []);

  useEffect(() => {
    if (captureBoot || !isTauri) return;
    let unlisten: (() => void) | undefined;
    void listen<ICommitPushEvent>("commit-push", (event) => {
      void onCommitPushEvent(event.payload);
    }).then((stop) => {
      unlisten = stop;
    });
    return () => unlisten?.();
  }, [onCommitPushEvent]);

  useEffect(() => {
    if (captureBoot || !isTauri) return;
    let unlisten: (() => void) | undefined;
    void listen<boolean>("tag-hot", (event) => {
      setIsTagHot(event.payload);
    }).then((stop) => {
      unlisten = stop;
    });
    let unlistenDrag: (() => void) | undefined;
    void listen<boolean>("tag-dragging", (event) => {
      setIsTagDragging(event.payload);
    }).then((stop) => {
      unlistenDrag = stop;
    });
    let unlistenAnchor: (() => void) | undefined;
    void listen<boolean>("panel-from-bottom", (event) => {
      setIsPanelFromBottom(event.payload);
    }).then((stop) => {
      unlistenAnchor = stop;
      void invoke("sync_dock_geometry", {
        expanded: panelOpenRef.current,
      }).catch(() => {});
    });
    return () => {
      unlisten?.();
      unlistenDrag?.();
      unlistenAnchor?.();
    };
  }, []);

  useEffect(() => {
    if (captureBoot || !isTauri) return;
    if (panelOpen) {
      return;
    }
    void invoke("sync_dock_geometry", { expanded: false }).catch(() => {});
  }, [panelOpen]);

  // 展开状态下的提示交给 sonner；展开面板时也补显还没过期的一条，收起时清掉 sonner 避免残留
  useEffect(() => {
    if (!panelOpen) {
      dismissToast();
      return;
    }
    if (toast) {
      showToast(
        toast.kind,
        toast.title,
        toast.message,
        captureBoot ? Infinity : TOAST_DURATION_MS,
      );
    }
  }, [toast, panelOpen]);

  useEffect(() => {
    if (!toast || captureBoot) {
      return;
    }
    const timer = window.setTimeout(() => {
      setToast(null);
      dismissToast();
    }, TOAST_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // 按云朵实际高度给窗口留位，文案长短不同时 Tag 不会被盖住
  // 面板内容高度变化（切页、增删项目）时，用显式高度做过渡动画
  useLayoutEffect(() => {
    const el = bodyInnerRef.current;
    if (!panelOpen || !el) {
      setBodyHeight(null);
      setIsBodyScrollable(false);
      return;
    }
    const body = el.parentElement!;
    const panel = body.parentElement!;
    // 仅基于内容真实高度与面板最大可用高度判断是否需要滚动条，不监听 body 过渡动画帧，
    // 避免滚动条闪现改变宽度（6px）引发折行 → 高度变化 → 滚动条反复开关的反馈振荡。
    const syncLayout = () => {
      const contentHeight = Math.ceil(el.getBoundingClientRect().height);
      const panelStyle = getComputedStyle(panel);
      const maxPanelH = parseFloat(panelStyle.maxHeight);
      const borderY =
        (parseFloat(panelStyle.borderTopWidth) || 0) +
        (parseFloat(panelStyle.borderBottomWidth) || 0);
      const maxBodyH = Number.isFinite(maxPanelH)
        ? Math.max(0, maxPanelH - borderY - body.offsetTop)
        : Infinity;
      const targetHeight = Number.isFinite(maxBodyH)
        ? Math.min(contentHeight, Math.floor(maxBodyH))
        : contentHeight;
      setBodyHeight((prev) => (prev === targetHeight ? prev : targetHeight));
      setIsBodyScrollable((prev) =>
        prev ? contentHeight > maxBodyH - 2 : contentHeight > maxBodyH + 1,
      );
    };
    const observer = new ResizeObserver(syncLayout);
    observer.observe(el);
    window.addEventListener("resize", syncLayout);
    syncLayout();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncLayout);
    };
  }, [panelOpen, loadError]);

  // 把面板的实时布局框同步给底层原生 macOS NSVisualEffectView（仅纯几何同步，不触发 React 状态更新）
  useLayoutEffect(() => {
    if (captureBoot || !isTauri) {
      return;
    }
    const panel = panelRef.current;
    if (!panelOpen || !panel) {
      void invoke("sync_panel_glass", {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        radius: 20,
        visible: false,
      }).catch(() => {});
      return;
    }
    // 关闭动画期间保持底层原生毛玻璃可见且尺寸冻结，随 NSWindow 同步滑出淡出，不提前闪消失
    if (isPanelClosing) {
      return;
    }
    let lastKey = "";
    let rafId = 0;
    const pushFrame = () => {
      rafId = 0;
      const x = panel.offsetLeft;
      const y = panel.offsetTop;
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const key = `${x},${y},${width},${height}`;
      if (key === lastKey) {
        return;
      }
      lastKey = key;
      void invoke("sync_panel_glass", {
        x,
        y,
        width,
        height,
        radius: 20,
        visible: width > 0 && height > 0,
      }).catch(() => {});
    };
    const schedule = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(pushFrame);
      }
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(panel);
    window.addEventListener("resize", schedule);
    pushFrame();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [panelOpen, isPanelClosing, isPanelFromBottom]);

  useLayoutEffect(() => {
    const el = cloudRef.current;
    if (panelOpen || !el) {
      setCloudBand(0);
      return;
    }
    // Tag 顶边 = band + 22，尾巴尖 = 8 + 高度 + 6；+4 让尾巴尖停在 Tag 上方 12px
    setCloudBand(Math.ceil(el.offsetHeight + 4));
  }, [panelOpen, toast]);

  useEffect(() => {
    if (captureBoot || !isTauri) {
      return;
    }
    void invoke("set_result_cloud", { band: cloudBand }).catch((error) => {
      console.error("同步结果提示高度失败", error);
    });
  }, [cloudBand]);

  useEffect(() => {
    if (captureBoot) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (shortcutRecordingRef.current) {
          return;
        }
        if (introComplete && inIntro) {
          setIntroStep(-1);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        onCollapsePanel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCollapsePanel, settingsOpen, introComplete, inIntro]);

  useEffect(() => {
    if (captureBoot || !isTauri) return;

    let unlistenBlur: (() => void) | undefined;
    let unlistenDock: (() => void) | undefined;

    void (async () => {
      const win = getCurrentWindow();
      unlistenBlur = await win.listen("tauri://blur", onCollapsePanel);
      unlistenDock = await listen("dock-blur", onCollapsePanel);
    })();

    return () => {
      unlistenBlur?.();
      unlistenDock?.();
    };
  }, [onCollapsePanel]);

  function finishIntro() {
    if (introComplete) {
      // 从设置里重看引导：直接退出引导，不重新走初始化流程
      setIntroStep(-1);
      return;
    }
    try {
      localStorage.setItem(INTRO_STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
    setIntroComplete(true);
    setIntroStep(-1);
    void refreshList();
  }

  function replayIntro() {
    setSettingsOpen(false);
    setIntroStep(0);
  }

  function onQuitApp() {
    if (!isTauri) {
      return;
    }
    void invoke("quit_app").catch((e) => console.error("退出应用失败", e));
  }

  async function onTagContextMenu(event: React.MouseEvent) {
    event.preventDefault();
    if (!isTauri) {
      return;
    }
    try {
      const msg = getMessages();
      const menu = await Menu.new({
        items: [
          { text: msg.showPanel, action: () => onExpandPanel() },
          { item: "Separator" },
          { text: msg.quitApp, action: () => onQuitApp() },
        ],
      });
      await menu.popup();
    } catch (e) {
      console.error("打开标签右键菜单失败", e);
    }
  }

  /** 选目录期间面板失焦不能收起 */
  async function pickDirectory(title: string) {
    isPickingRef.current = true;
    try {
      return await invoke<string | null>("pick_project_directory", { title });
    } finally {
      isPickingRef.current = false;
    }
  }

  const [scanResult, setScanResult] = useState<{ root: string; repos: IScannedRepo[] } | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  async function onScanFolder() {
    if (!inMain) return;
    const root = await pickDirectory(t.pickScanRootTitle);
    if (root == null) return;
    setSettingsOpen(false);
    setIsScanning(true);
    try {
      setScanResult({ root, repos: await invoke<IScannedRepo[]>("scan_git_repos", { root }) });
    } catch (e) {
      console.error("扫描 git 仓库失败", e);
      setToast({ title: t.scanFailed, message: String(e), kind: "err" });
    }
    setIsScanning(false);
  }

  async function onAddScanned(paths: string[]) {
    try {
      const added = await invoke<ProjectView[]>("add_projects", { paths });
      setRows((prev) => [...prev, ...added.map((project) => ({ project, uiState: "idle" as const }))]);
      setScanResult(null);
      setToast({ title: t.addedCount(added.length), message: "", kind: "ok" });
    } catch (e) {
      console.error("批量添加项目失败", e);
      setLoadError(String(e));
    }
  }

  async function handleAddProject() {
    if (!inMain) return;
    const selected = await pickDirectory(t.pickRepoTitle);
    if (selected == null) return;
    try {
      const added = await invoke<ProjectView>("add_project", { path: selected });
      setRows((prev) => [...prev, { project: added, uiState: "idle" }]);
    } catch (e) {
      const message = String(e);
      // 与 commands.rs 的 DUPLICATE_PROJECT_PREFIX 一致
      if (message.startsWith("DUPLICATE_PROJECT:")) {
        setToast({ title: t.alreadyAdded, message: t.alreadyAddedMessage, kind: "info" });
        setFlashId(message.slice("DUPLICATE_PROJECT:".length));
        return;
      }
      console.error("添加项目失败", e);
      setLoadError(message);
    }
  }

  async function handleRemove(id: string) {
    try {
      await invoke("remove_project", { id });
      setRows((prev) => prev.filter((r) => r.project.id !== id));
    } catch (e) {
      setLoadError(String(e));
    }
  }

  // 状态由后端 commit-push 事件驱动（见下方 useEffect），diff 窗口发起的提交也会同步过来
  async function handleCommitPush(row: ProjectRowState) {
    if (!inMain || row.project.gitClean || row.uiState === "running") {
      return;
    }
    try {
      await invoke<CommitPushResult>("run_commit_push", {
        id: row.project.id,
        language: readLanguage(),
      });
    } catch (e) {
      console.error("提交并推送失败", e);
    }
  }

  async function pullProject(id: string) {
    const t = getMessages();
    try {
      const output = await invoke<string>("run_pull", { id });
      setToast({ title: t.pulled, message: output, kind: "ok" });
    } catch (e) {
      console.error("拉取失败", e);
      setToast({ title: t.pullFailed, message: String(e), kind: "err" });
    }
    try {
      const refreshed = await invoke<ProjectView>("refresh_project_status", { id });
      setRows((prev) => prev.map((r) => (r.project.id === id ? { ...r, project: refreshed } : r)));
    } catch (e) {
      console.error("刷新项目状态失败", e);
    }
  }

  // 按展开时定下的顺序；之后新加的项目排在末尾
  const sortedRows = [...rows].sort(
    (a, b) =>
      (rowOrder.indexOf(a.project.id) + 1 || rowOrder.length + 1) -
      (rowOrder.indexOf(b.project.id) + 1 || rowOrder.length + 1),
  );
  function onDiffOpened() {
    if (!isDiffHintSeen) {
      localStorage.setItem(DIFF_HINT_SEEN_KEY, "1");
      setIsDiffHintSeen(true);
    }
    onCollapsePanel();
  }

  // 新手提示依次出现：先教「点击查看改动」，再提醒「一键会推送」，都学会后整行不显示
  const topHint =
    !isDiffHintSeen && rows.some((r) => !r.project.gitClean)
      ? t.diffHint
      : isCommitHintSeen
        ? null
        : t.commitHint;

  const projectCount = rows.length;
  const keyword = projectQuery.trim().toLowerCase();
  const visibleRows = keyword
    ? sortedRows.filter(
        (r) =>
          r.project.displayName.toLowerCase().includes(keyword) ||
          r.project.path.toLowerCase().includes(keyword),
      )
    : sortedRows;
  const showHeaderAdd = inMain;

  return (
    <div
      className={`desktop${panelOpen ? " desktop--expanded" : " desktop--tag"}${
        isTagHot ? " is-hot" : ""
      }${isTagDragging ? " is-dragging" : ""}`}
      style={{ "--cloud-band": `${cloudBand}px` } as CSSProperties}
    >
      {panelOpen ? null : (
        <>
          {toast ? (
            <div ref={cloudRef} className={`cloud cloud--${toast.kind}`} role="status">
              <span className="cloud-icon" aria-hidden>
                {toast.kind === "ok" ? <Check /> : toast.kind === "info" ? <Info /> : <X />}
              </span>
              <span className="cloud-body">
                <strong>{toast.title}</strong>
                <span>{toast.message}</span>
              </span>
              <svg className="cloud-timer" aria-hidden>
                <defs>
                  <linearGradient id="cloud-timer-grad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" />
                    <stop offset="1" />
                  </linearGradient>
                </defs>
                <rect width="100%" height="100%" rx="15" pathLength="100" />
              </svg>
            </div>
          ) : null}
          <div className="tag-handle" aria-hidden>
            <span />
            <span />
            <span />
          </div>
          <button
            type="button"
            className={`tag${isTagHot ? " tag--hot" : ""}`}
            aria-expanded={false}
            aria-label="ASURADA"
            title="ASURADA"
            onClick={onExpandPanel}
            onContextMenu={(event) => void onTagContextMenu(event)}
          >
          <span className={`tag-logo-wrap${isAnyRunning ? " is-running" : ""}`}>
            <img className="tag-logo" src={logoUrl} alt="" />
          </span>
          {hasUnreadFailure ? (
            <span className="tag-pending is-failed" aria-label={t.tagFailed} />
          ) : isAnyDirty ? (
            <span className="tag-pending" aria-label={t.tagPending} />
          ) : null}
        </button>
        </>
      )}

      {panelOpen ? (
        <aside
          ref={panelRef}
          className={`panel${isTauri && !captureBoot ? " panel--native" : ""}${
            isPanelFromBottom ? " panel--up" : ""
          }${isPanelClosing ? " panel--closing" : ""}`}
          role="dialog" aria-label={t.panel}>
          <header className="chrome">
            <div className="title-wrap">
              {settingsOpen || isCheckOpen ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="-ml-1.5 text-muted-foreground"
                  aria-label={t.back}
                  title={t.back}
                  onClick={() => {
                    setSettingsOpen(false);
                    setIsCheckOpen(false);
                  }}
                >
                  <ChevronLeft />
                </Button>
              ) : null}
              {/* 从设置、环境检查等子页回到项目列表 */}
              <button
                type="button"
                className="home"
                aria-label={t.backToMain}
                title={t.backToMain}
                onClick={() => {
                  setSettingsOpen(false);
                  setIsCheckOpen(false);
                }}
              >
                <span className="brand">
                  <img src={logoUrl} alt="" />
                </span>
                <span className="title">ASURADA</span>
              </button>
              {isEnvFailed ? (
                <Button
                  size="icon-xs"
                  className="rounded-full bg-(--warn-bg) text-(--warn-fg) hover:bg-(--risk-ico)"
                  aria-label={t.envIssue}
                  title={t.envIssue}
                  onClick={() => setIsCheckOpen((open) => !open)}
                >
                  <TriangleAlert />
                </Button>
              ) : null}
            </div>
            <div className="flex items-center gap-0.5 text-muted-foreground">
              {showHeaderAdd ? (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={t.addProject} title={t.addProject}>
                      <Plus />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => void handleAddProject()}>
                      <FolderOpen />
                      {t.addSingleProject}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void onScanFolder()}>
                      <FolderSearch />
                      {t.scanFolder}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {inMain ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="relative aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                  aria-label={pendingUpdate ? `${t.settings} · ${t.newVersion(pendingUpdate.version)}` : t.settings}
                  title={pendingUpdate ? t.newVersion(pendingUpdate.version) : t.settings}
                  aria-pressed={settingsOpen}
                  onClick={() => setSettingsOpen((o) => !o)}
                >
                  <Settings />
                  {/* 有新版本：红点提示去设置里更新，装完重启后自然消失 */}
                  {pendingUpdate ? (
                    <span className="absolute top-1 right-1 size-1.5 rounded-full bg-(--err) ring-2 ring-(--surface)" aria-hidden />
                  ) : null}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t.collapse}
                title={t.collapse}
                onClick={onCollapsePanel}
              >
                <ChevronRight />
              </Button>
            </div>
          </header>

          {loadError ? (
            <Alert variant="destructive" className="mx-4 mb-2.5 w-auto">
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          ) : null}

          <div
            className={`panel-body${isBodyScrollable ? " is-scrollable" : ""}`}
            style={bodyHeight === null ? undefined : { height: bodyHeight }}
          >
            <div ref={bodyInnerRef} className="panel-body-inner">
            {inMain && projectCount > 0 && !settingsOpen && topHint ? (
              <div
                role="status"
                className="mb-3 flex items-center gap-2 rounded-xl border border-(--hairline) bg-(--glass-pill-bg) px-2.5 py-2 text-xs leading-snug text-(--risk-fg)"
              >
                <Info className="size-3.5 flex-none opacity-80" aria-hidden />
                {topHint}
              </div>
            ) : null}

            {inIntro ? (
              <IntroView
                step={introStep}
                isReplay={introComplete}
                onSkip={finishIntro}
                onNext={() =>
                  setIntroStep((s) =>
                    s >= t.introSteps.length - 1 ? s : s + 1,
                  )
                }
                onStart={finishIntro}
                onGoTo={setIntroStep}
              />
            ) : isScanning ? (
              <p className="flex items-center justify-center gap-2 p-6 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {t.scanning}
              </p>
            ) : scanResult && inMain ? (
              <ScanView
                result={scanResult}
                onCancel={() => setScanResult(null)}
                onAdd={(paths) => void onAddScanned(paths)}
              />
            ) : settingsOpen && inMain ? (
              <div className="flex flex-col gap-3">
                <SettingsGroup title={t.settingsGeneral}>
                  <SettingsThemeRow />
                  <SettingsLanguageRow />
                  <SettingsShortcutRow
                    active={settingsOpen}
                    initialDisplay={captureBoot?.toggleShortcutDisplay}
                    skipInvoke={captureBoot?.skipInvoke}
                    onToast={setToast}
                    onRecordingChange={handleShortcutRecordingChange}
                  />
                  <SettingsDiffSizeRow
                    active={settingsOpen}
                    skipInvoke={captureBoot?.skipInvoke}
                  />
                  {/* 开发版不注册 autostart 插件；截图模式仍显示以保持界面完整 */}
                  {(!import.meta.env.DEV || captureBoot) && (
                    <SettingsAutostartRow skipInvoke={captureBoot?.skipInvoke} />
                  )}
                </SettingsGroup>
                <SettingsGroup title={t.settingsCommit}>
                  <SettingsAgentRow active={settingsOpen} skipInvoke={captureBoot?.skipInvoke} />
                  <SettingsConfirmCommitRow />
                  <SettingsPrewarmCommitRow />
                </SettingsGroup>
                <SettingsGroup title={t.settingsAbout}>
                  <SettingsUpdateRow
                    skipInvoke={captureBoot?.skipInvoke}
                    pendingUpdate={pendingUpdate}
                    onFoundUpdate={setPendingUpdate}
                  />
                  <button type="button" className={SETTINGS_ROW_CLASS} onClick={replayIntro}>
                    <span>{t.viewIntro}</span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className={`${SETTINGS_ROW_CLASS} text-destructive hover:bg-destructive/10`}
                    onClick={onQuitApp}
                  >
                    <span>{t.quitApp}</span>
                    <Power className="size-4" aria-hidden />
                  </button>
                </SettingsGroup>
              </div>
            ) : agentPickList ? (
              <AgentPickView
                list={agentPickList}
                onRescan={() => void loadAgentPick()}
                onConfirm={(id) => void onConfirmAgent(id)}
              />
            ) : preflightLoading ? (
              <PreflightGateView loading checks={preflight?.checks} />
            ) : isCheckOpen && isEnvFailed && preflight ? (
              <PreflightFailView
                result={preflight}
                onRecheck={() => void runPreflight()}
                onBack={() => setIsCheckOpen(false)}
              />
            ) : loading ? (
              <p className="p-6 text-center text-muted-foreground">{t.loading}</p>
            ) : projectCount === 0 ? (
              <div className="px-1 pt-8 pb-3 text-center">
                <LogoHero badge="+" />
                <h2 className={HEADING_CLASS}>{t.emptyTitle}</h2>
                <p className={LEAD_CLASS}>
                  {t.emptyLead}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button disabled={!inMain} onClick={() => void handleAddProject()}>
                    {t.addProject}
                  </Button>
                  <Button variant="outline" disabled={!inMain} onClick={() => void onScanFolder()}>
                    {t.scanFolder}
                  </Button>
                </div>
              </div>
            ) : (
              <>
              <label className="mb-2.5 flex h-8.5 items-center gap-2 rounded-xl border border-(--hairline) bg-(--glass-inset-bg) px-2.5 text-sm text-muted-foreground transition-[border-color,box-shadow,background-color] duration-150 focus-within:border-ring focus-within:bg-(--surface) focus-within:ring-3 focus-within:ring-ring/35">
                <Search className="size-3.5 shrink-0 opacity-75" />
                <input
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground/80"
                  placeholder={t.searchProjects}
                  aria-label={t.searchProjects}
                  value={projectQuery}
                  onChange={(e) => setProjectQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && projectQuery) {
                      e.stopPropagation();
                      setProjectQuery("");
                    }
                  }}
                />
                {projectQuery ? (
                  <button
                    type="button"
                    className="grid size-4 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    aria-label={t.clearSearch}
                    onClick={() => setProjectQuery("")}
                  >
                    <X className="size-3" />
                  </button>
                ) : null}
              </label>
              <ProjectListBar count={visibleRows.length} sort={projectSort} onChangeSort={onChangeProjectSort} />
              {visibleRows.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">{t.noMatchingProjects}</p>
              ) : null}
              <ul className="flex flex-col gap-2">
                {visibleRows.map((row) => (
                  <ProjectRow
                    key={row.project.id}
                    row={row}
                    canCommit={inMain}
                    onCommit={() => void handleCommitPush(row)}
                    onPull={() => pullProject(row.project.id)}
                    onRemove={() => void handleRemove(row.project.id)}
                    isFlashing={flashId === row.project.id}
                    onFlashEnd={() => setFlashId(null)}
                    onDiffOpened={onDiffOpened}
                  />
                ))}
              </ul>
              </>
            )}
            </div>
          </div>
        </aside>
      ) : null}

      {/* 收起时用云朵提示，展开时才挂 sonner */}
      {panelOpen ? <Toaster duration={captureBoot ? Infinity : TOAST_DURATION_MS} /> : null}
    </div>
  );
}

/** 扫描结果：未添加的默认勾选，已添加的灰掉 */
function ScanView({
  result,
  onCancel,
  onAdd,
}: {
  result: { root: string; repos: IScannedRepo[] };
  onCancel: () => void;
  onAdd: (paths: string[]) => void;
}) {
  const { t } = useLanguage();
  const [checkedPaths, setCheckedPaths] = useState(
    () => new Set(result.repos.filter((r) => !r.isAdded).map((r) => r.path)),
  );

  function onToggleRepo(path: string) {
    setCheckedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }

  return (
    <div className="px-1 pt-2 pb-3">
      <h2 className={`${HEADING_CLASS} text-center`}>
        {result.repos.length ? t.scanTitle(result.repos.length) : t.scanEmpty}
      </h2>
      {/* 完整路径太长会被截断、看起来不居中；只显示文件夹名，悬停看完整路径 */}
      <p className="mb-3 truncate text-center text-xs text-muted-foreground" title={result.root}>
        {t.scanLead(result.root.slice(result.root.lastIndexOf("/") + 1))}
      </p>
      {result.repos.length ? (
        <ul className={`${CHECKS_CLASS} flex flex-col gap-0.5 px-1.5 py-1.5`}>
          {result.repos.map((repo) => (
            <li key={repo.path}>
              <label
                className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 ${
                  repo.isAdded ? "opacity-50" : "cursor-pointer hover:bg-accent"
                }`}
                title={repo.path}
              >
                <Checkbox
                  checked={repo.isAdded || checkedPaths.has(repo.path)}
                  disabled={repo.isAdded}
                  onCheckedChange={() => onToggleRepo(repo.path)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-(--ink-strong)">{repo.name}</span>
                  {/* 选的目录本身就是仓库时相对路径是「.」，不显示 */}
                  {repo.relativePath !== repo.name && repo.relativePath !== "." ? (
                    <span className="block truncate text-xs text-muted-foreground">
                      {repo.relativePath}
                    </span>
                  ) : null}
                </span>
                {repo.isAdded ? (
                  <span className="flex-none text-xs text-muted-foreground">{t.scanAdded}</span>
                ) : null}
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex justify-center gap-2">
        <Button variant="ghost" className="text-muted-foreground" onClick={onCancel}>
          {result.repos.length ? t.cancel : t.back}
        </Button>
        {result.repos.length ? (
          <Button disabled={!checkedPaths.size} onClick={() => onAdd([...checkedPaths])}>
            {t.addSelected(checkedPaths.size)}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function IntroView({
  step,
  isReplay = false,
  onSkip,
  onNext,
  onStart,
  onGoTo,
}: {
  step: number;
  isReplay?: boolean;
  onSkip: () => void;
  onNext: () => void;
  onStart: () => void;
  onGoTo: (step: number) => void;
}) {
  const { t } = useLanguage();
  const isLast = step === t.introSteps.length - 1;

  return (
    <div className="px-1 pt-2 pb-3 text-center">
      <LogoHero />
      {/* 各页文案叠在同一格里，高度取最高的那页，切页时面板不跳；只显示当前页 */}
      <div className="grid">
        {t.introSteps.map((content, i) => (
          <div
            key={i}
            className={`col-start-1 row-start-1 ${i === step ? "" : "invisible"}`}
            aria-hidden={i !== step}
          >
            <h2 className={HEADING_CLASS}>{content.title}</h2>
            {content.sub ? (
              <p className="mb-2 text-xs font-medium text-muted-foreground">{content.sub}</p>
            ) : null}
            <p className={LEAD_CLASS}>{content.lead}</p>
          </div>
        ))}
      </div>
      {/* 圆点可点击切页；按钮带内边距，点击区域比 7px 的圆点大 */}
      <div className="mb-3 flex justify-center">
        {t.introSteps.map((_, i) => (
          <button
            key={i}
            type="button"
            className="group flex items-center p-[5px]"
            aria-label={t.introPage(i + 1)}
            aria-current={i === step ? "step" : undefined}
            onClick={() => onGoTo(i)}
          >
            <span
              className={`h-[7px] rounded-full transition-all ${
                i === step ? "w-4 bg-ring" : "w-[7px] bg-(--dot-off) group-hover:bg-muted-foreground"
              }`}
            />
          </button>
        ))}
      </div>
      <div className="flex items-center justify-end gap-2">
        {isReplay && isLast ? null : (
          <Button variant="ghost" className="text-muted-foreground" onClick={onSkip}>
            {t.skip}
          </Button>
        )}
        <Button onClick={isLast ? onStart : onNext}>
          {isLast ? (isReplay ? t.done : t.getStarted) : t.next}
        </Button>
      </div>
    </div>
  );
}

/** 各 Agent 官方文档里 macOS 的安装命令（2026-11 核对），顺序同 agents.rs */
const AGENT_INSTALL_COMMANDS: Record<string, string> = {
  pi: "curl -fsSL https://pi.dev/install.sh | sh",
  claude: "curl -fsSL https://claude.ai/install.sh | bash",
  codex: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
  grok: "curl -fsSL https://x.ai/cli/install.sh | bash",
  opencode: "curl -fsSL https://opencode.ai/v2/install | bash",
  cursor: "curl -fsSL https://cursor.com/install | bash",
  kimi: "curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash",
};

async function copyText(text: string) {
  // 打包后用系统剪贴板命令；开发模式的网页预览里没有 Tauri，退回浏览器剪贴板
  if (isTauri) {
    await invoke("copy_text", { text });
  } else {
    await navigator.clipboard.writeText(text);
  }
}

/** 一个都没装时：列出官方安装命令，点击复制 */
function AgentInstallList({ list }: { list: IAgentList }) {
  const { t } = useLanguage();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function onCopyCommand(id: string) {
    try {
      await copyText(AGENT_INSTALL_COMMANDS[id]);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1500);
    } catch (e) {
      console.error("复制安装命令失败", e);
    }
  }

  return (
    <div className={`${CHECKS_CLASS} flex flex-col gap-0.5 px-1.5 py-1.5`}>
      {list.agents.map((a) => (
        <button
          key={a.id}
          type="button"
          className="group flex min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-accent"
          aria-label={`${t.copyCommand}：${a.name}`}
          title={AGENT_INSTALL_COMMANDS[a.id]}
          onClick={() => void onCopyCommand(a.id)}
        >
          <span className="w-24 flex-none text-sm font-medium text-(--ink-strong)">{a.name}</span>
          <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
            {AGENT_INSTALL_COMMANDS[a.id]}
          </code>
          <span className="flex flex-none items-center gap-1 text-xs text-muted-foreground group-hover:text-(--ink-strong)">
            {copiedId === a.id ? (
              <>
                <Check className="size-3.5" aria-hidden />
                {t.copied}
              </>
            ) : (
              <Copy className="size-3.5" aria-hidden />
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

/** 首次使用选 Agent：只列已安装的，默认选中推荐的那个；一个都没装时给安装命令 */
function AgentPickView({
  list,
  onRescan,
  onConfirm,
}: {
  list: IAgentList;
  onRescan: () => void;
  onConfirm: (id: string) => void;
}) {
  const { t } = useLanguage();
  const [selectedId, setSelectedId] = useState(list.current);
  const [isScanning, setIsScanning] = useState(false);

  // 列表刷新后（重新检测）默认选中新的推荐项
  useEffect(() => {
    setSelectedId(list.current);
    setIsScanning(false);
  }, [list]);

  function onRescanAgents() {
    setIsScanning(true);
    onRescan();
  }

  if (!list.current) {
    return (
      <div className={GATE_CLASS}>
        <LogoHero badge="!" />
        <h2 className={HEADING_CLASS}>{t.agentNoneTitle}</h2>
        <p className={LEAD_CLASS}>{t.agentNoneLead}</p>
        <AgentInstallList list={list} />
        <Button disabled={isScanning} onClick={onRescanAgents}>
          {isScanning ? <Loader2 className="animate-spin" /> : null}
          {t.agentRescan}
        </Button>
      </div>
    );
  }

  return (
    <div className={GATE_CLASS}>
      <LogoHero />
      <h2 className={HEADING_CLASS}>{t.agentPickTitle}</h2>
      <p className={LEAD_CLASS}>{t.agentPickLead}</p>
      {/* 只列本机已安装的，圆形胶囊，可换行 */}
      <div className="mb-3.5 flex flex-wrap justify-center gap-2" role="radiogroup">
        {list.agents
          .filter((a) => a.isInstalled)
          .map((a) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={a.id === selectedId}
              className={`inline-flex h-8 items-center rounded-full border px-3.5 text-sm transition-colors ${
                a.id === selectedId
                  ? "border-transparent bg-primary font-medium text-primary-foreground"
                  : "bg-card text-(--ink-2) hover:bg-accent"
              }`}
              onClick={() => setSelectedId(a.id)}
            >
              {a.name}
            </button>
          ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          variant="ghost"
          className="text-muted-foreground"
          disabled={isScanning}
          onClick={onRescanAgents}
        >
          {t.agentRescan}
        </Button>
        <Button disabled={!selectedId} onClick={() => selectedId && onConfirm(selectedId)}>
          {t.continue}
        </Button>
      </div>
    </div>
  );
}

function PreflightGateView({
  loading,
  checks,
}: {
  loading: boolean;
  checks?: PreflightItem[];
}) {
  const { t } = useLanguage();
  const items = checks?.length
    ? checks
    : [
        { id: "agent", ok: false, message: "" },
        { id: "git", ok: false, message: "" },
      ];

  return (
    <div className={GATE_CLASS}>
      {loading ? (
        <div className="logo-loader" aria-hidden>
          <span className="logo-loader-ring" />
          <span className="logo-loader-orbit">
            <i />
            <i />
          </span>
          <img src={logoUrl} alt="" />
        </div>
      ) : null}
      <h2 className={HEADING_CLASS}>{loading ? t.checkingEnv : t.envCheck}</h2>
      <p className={LEAD_CLASS}>{t.envLead}</p>
      <div className={CHECKS_CLASS}>
        {items.map((c) => (
          <PreflightCheckRow key={c.id} item={c} loading={loading} />
        ))}
      </div>
    </div>
  );
}

function PreflightFailView({
  result,
  onRecheck,
  onBack,
}: {
  result: PreflightResult;
  onRecheck: () => void;
  onBack: () => void;
}) {
  const { t } = useLanguage();
  const [agentList, setAgentList] = useState<IAgentList | null>(null);

  useEffect(() => {
    if (!isTauri) {
      return;
    }
    fetchAgents()
      .then(setAgentList)
      .catch((e) => console.error("读取 Agent 列表失败", e));
  }, [result]);

  return (
    <div className={GATE_CLASS}>
      <LogoHero badge="!" />
      <h2 className={HEADING_CLASS}>{t.envFailTitle}</h2>
      <p className={LEAD_CLASS}>{t.envFailLead}</p>
      <div className={CHECKS_CLASS}>
        {result.checks.map((c) => (
          <PreflightCheckRow key={c.id} item={c} loading={false} />
        ))}
      </div>
      {/* Agent 不可用时可以直接换一个已安装的，换完自动重新检查 */}
      {agentList && result.checks.some((c) => c.id === "agent" && !c.ok) ? (
        <div className="mb-3.5 flex items-center gap-2 text-xs text-muted-foreground">
          <span>{t.agentSwitch}</span>
          <AgentSelect
            list={agentList}
            onChange={(id) =>
              void saveAgent(id)
                .then(onRecheck)
                .catch((e) => console.error("保存 Agent 失败", e))
            }
          />
        </div>
      ) : null}
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="ghost" className="text-muted-foreground" onClick={onBack}>
          {t.back}
        </Button>
        <Button onClick={onRecheck}>{t.recheck}</Button>
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">{result.summary}</p>
    </div>
  );
}

function PreflightCheckRow({
  item,
  loading,
}: {
  item: PreflightItem;
  loading: boolean;
}) {
  const { t } = useLanguage();
  const meta = t.preflightChecks[item.id] ?? {
    label: item.id,
    detail: item.message,
  };
  return (
    <div className="flex items-start gap-2 py-1.5 text-(--ink-2) not-first:border-t not-first:border-dashed">
      <span
        className={`grid size-[18px] flex-none place-items-center rounded-full [&_svg]:size-3 [&_svg]:stroke-3 ${
          loading
            ? "bg-accent text-accent-foreground"
            : item.ok
              ? "bg-(--ok-bg) text-(--ok)"
              : "bg-(--err-bg) text-(--err)"
        }`}
      >
        {loading ? <Loader2 className="animate-spin" /> : item.ok ? <Check /> : <X />}
      </span>
      <div>
        <div className="font-semibold text-(--ink-strong)">{meta.label}</div>
        <div className="mt-0.5 text-xs leading-snug text-muted-foreground">
          {!item.ok && item.message ? item.message : meta.detail}
        </div>
      </div>
    </div>
  );
}

const GATE_CLASS = "flex flex-col items-center px-1 pt-2 pb-3 text-center";
const CHECKS_CLASS = "glass-card mb-3.5 self-stretch rounded-2xl border px-3 py-2.5 text-left";

/** 项目行状态文字与圆点的颜色 */
const STATUS_CLASS: Record<RowKind, { text: string; pip: string }> = {
  // 提交信息用等宽，更像开发工具里的 commit 列表
  clean: { text: "font-mono text-[12.5px] text-(--ink-2)", pip: "mt-[7.5px] bg-(--pip-off)" },
  dirty: {
    text: "text-(--ink-2)",
    pip: "size-1.5 bg-(--warn)",
  },
  run: { text: "text-accent-foreground", pip: "bg-ring animate-pulse" },
  ok: { text: "font-mono text-[12.5px] text-(--ok)", pip: "mt-[7.5px] bg-(--ok)" },
  err: { text: "text-(--err)", pip: "mt-[7.5px] bg-(--err)" },
};

/** 提交信息最多两行；被截断时悬停显示完整内容 */
function CommitTip({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Tooltip
      open={isOpen}
      onOpenChange={(open) => {
        const el = ref.current;
        setIsOpen(open && !!el && el.scrollHeight > el.clientHeight + 1);
      }}
    >
      <TooltipTrigger asChild>
        <span ref={ref} className="line-clamp-2 min-w-0 flex-1">
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-[300px] whitespace-pre-wrap">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

function ProjectRow({
  row,
  canCommit,
  onCommit,
  onPull,
  onRemove,
  isFlashing,
  onFlashEnd,
  onDiffOpened,
}: {
  row: ProjectRowState;
  canCommit: boolean;
  onCommit: () => void;
  onPull: () => Promise<void>;
  onRemove: () => void;
  isFlashing: boolean;
  onFlashEnd: () => void;
  onDiffOpened: () => void;
}) {
  // 行内确认浮层：移除项目，或开了「提交前确认」时的提交
  const [confirmAction, setConfirmAction] = useState<"remove" | "commit" | null>(null);
  const isConfirming = confirmAction !== null;
  const [isPulling, setIsPulling] = useState(false);
  const [isLogCopied, setIsLogCopied] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (isFlashing) {
      rowRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [isFlashing]);
  const { t } = useLanguage();
  const pres = getRowPresentation(row, t);
  const isRunning = row.uiState === "running";
  const primaryDisabled = pres.btnDisabled || !canCommit || isRunning;

  async function onOpenFolder() {
    try {
      await openPath(row.project.path);
    } catch (error) {
      console.error("打开文件夹失败", error);
    }
  }

  async function onCopyLog() {
    try {
      await copyText(`${row.project.path}\n\n${row.resultSummary ?? t.commitFailed}`);
      setIsLogCopied(true);
      window.setTimeout(() => setIsLogCopied(false), 1500);
    } catch (error) {
      console.error("复制失败日志失败", error);
    }
  }

  // 只有有变更的条目可点；点在行内按钮上时交给按钮自己处理
  const isDiffable = !row.project.gitClean && !isRunning;

  async function onOpenDiff(event: React.MouseEvent) {
    if (!isDiffable || isConfirming || (event.target as HTMLElement).closest("button")) {
      return;
    }
    try {
      await invoke("open_diff_window", { id: row.project.id });
      onDiffOpened();
    } catch (error) {
      console.error("打开 diff 窗口失败", error);
    }
  }

  return (
    <li
      ref={rowRef}
      className={`project-row group/row relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1.5 rounded-2xl border p-3 transition-[border-color,box-shadow,background-color] duration-150 ${
        !row.project.gitClean ? "is-dirty" : ""
      } ${isDiffable ? "is-diffable cursor-pointer" : ""} ${
        row.uiState === "failure"
          ? "is-failure"
          : row.uiState === "success"
            ? "is-success"
            : ""
      }${isFlashing ? " animate-[row-flash_0.7s_ease-in-out_2]" : ""}`}
      title={isDiffable ? t.viewChanges : undefined}
      onClick={(event) => void onOpenDiff(event)}
      onAnimationEnd={(e) => {
        if (e.animationName === "row-flash") {
          onFlashEnd();
        }
      }}
    >
      <div
        className="min-w-0 self-center truncate text-[13.5px] font-semibold tracking-[-0.01em] text-(--ink-strong)"
        title={row.project.path}
      >
        {row.project.displayName}
      </div>
      <div className="flex gap-1">
        {/* 禁用的按钮不响应鼠标，包一层 span 才能显示 tooltip */}
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex">
              <Button
                variant="outline"
                size="icon-sm"
                disabled={!canCommit || isRunning || isPulling}
                aria-label={isPulling ? t.pulling : t.pull}
                onClick={async () => {
                  setIsPulling(true);
                  await onPull();
                  setIsPulling(false);
                }}
              >
                {isPulling ? <Loader2 className="animate-spin" /> : <CloudDownload />}
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {isPulling ? t.pulling : t.pull}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex">
              <Button
                variant="outline"
                size="icon-sm"
                className={!primaryDisabled && !isPulling ? "btn-commit-ready" : undefined}
                disabled={primaryDisabled || isPulling}
                aria-label={pres.btnBusy ? t.committing : t.commitPush}
                onClick={() => {
                  if (isConfirmCommitEnabled()) {
                    setConfirmAction("commit");
                  } else {
                    onCommit();
                  }
                }}
              >
                {pres.btnBusy ? <Loader2 className="animate-spin" /> : <CloudUpload />}
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {pres.btnBusy ? t.committing : (pres.btnTitle ?? t.commitPush)}
          </TooltipContent>
        </Tooltip>
      </div>
      <div
        className={`col-span-full row-start-2 ${row.uiState === "failure" ? "mr-24" : "mr-16"} flex min-w-0 gap-1.5 leading-snug ${
          pres.kind === "dirty" || pres.kind === "run" ? "items-center" : "items-start"
        } ${STATUS_CLASS[pres.kind].text}`}
      >
        <span
          className={`size-1 flex-none rounded-full ${STATUS_CLASS[pres.kind].pip}`}
          aria-hidden
        />
        <CommitTip text={pres.statusText} />
      </div>
      {/* 提交中不允许打开/移除，直接不显示 */}
      {isRunning ? null : (
      <div className="col-start-2 row-start-2 flex gap-1 self-center justify-self-end text-muted-foreground">
        {row.uiState === "failure" ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="icon-sm" aria-label={t.copyLog} onClick={() => void onCopyLog()}>
                {/* Copy 图形撑满画布，比旁边图标显大，缩一档对齐视觉 */}
                {isLogCopied ? <Check /> : <Copy className="size-3.5" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{isLogCopied ? t.copied : t.copyLog}</TooltipContent>
          </Tooltip>
        ) : null}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon-sm"
              className="opacity-0 transition-opacity duration-150 group-focus-within/row:opacity-100 group-hover/row:opacity-100"
              aria-label={t.openFolder}
              onClick={onOpenFolder}
            >
              <FolderOpen />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t.openFolder}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon-sm"
              className="opacity-0 transition-opacity duration-150 group-focus-within/row:opacity-100 group-hover/row:opacity-100 hover:bg-destructive/10 hover:text-destructive"
              aria-label={t.removeProject}
              onClick={() => setConfirmAction("remove")}
            >
              <Trash2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t.removeProject}</TooltipContent>
        </Tooltip>
      </div>
      )}
      {isConfirming ? (
        <div
          className="animate-in fade-in-0 duration-150 absolute inset-0 z-2 flex items-center justify-end gap-2 rounded-[inherit] bg-(--panel) px-3 text-xs text-(--ink-strong) backdrop-blur-md"
          role="alertdialog"
          aria-label={confirmAction === "commit" ? t.confirmCommit : t.confirmRemove}
        >
          <span>
            {confirmAction === "commit"
              ? t.confirmCommitQuestion
              : t.confirmRemoveQuestion}
          </span>
          <Button variant="outline" size="sm" onClick={() => setConfirmAction(null)}>
            {t.cancel}
          </Button>
          {confirmAction === "commit" ? (
            <Button
              size="sm"
              onClick={() => {
                setConfirmAction(null);
                onCommit();
              }}
            >
              {t.commit}
            </Button>
          ) : (
            <Button
              size="sm"
              className="bg-destructive text-white hover:bg-destructive/85"
              onClick={onRemove}
            >
              {t.remove}
            </Button>
          )}
        </div>
      ) : null}
    </li>
  );
}

export default App;
