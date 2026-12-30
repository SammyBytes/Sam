import { Layer } from "../ui/layers";
import { FlowTabs } from "./FlowTabs";
import { editorId, front } from "./flows";
import { editors, ran } from "./running";
import { shortcut } from "./shortcuts";
import { LANGUAGES, language, setLanguage, t } from "./i18n";
import { checks, setChecks } from "./update";
import { For, Show, createEffect, createMemo, createSignal, untrack } from "solid-js";
import { AgentMark, brandOf } from "./AgentMark";
import { backend } from "./backend";
import { Icon, Tile, when } from "./parts";
import { AGENT_NAMES, AGENT_SITES, agentState, addProfile, freeName, matching, nameProblem, short, type Profile, type Provider } from "./projects";
import { example, openExample, agents, detect, closeDialog, create, current, openFolder, openSb, openProject, projects, providers, setCreating, keepProfiles, LAYOUTS, setLayout, variant, home, say, page, tutorial, takeGuide, go } from "./state";
import { finished } from "./lessonsDone";

function Start() {
  return (
    <>
      <button type="button" class="button button--primary" onClick={() => setCreating(true)}><Icon name="plus" />{t("new-project")}</button>
      <button type="button" class="button" onClick={openFolder}><Icon name="folder" />{t("open-folder")}</button>
      <button type="button" class="button" onClick={openSb}>{t("open-sb")}</button>
    </>
  );
}

const EXAMPLES = ["fix", "plan", "loop"] as const;

function Examples() {
  return (
    <section class="examples" aria-label={t("examples")}>
      <h2>{t("examples")}</h2>
      <div class="cards">
        <For each={[...EXAMPLES]}>{(key) => <button type="button" class="pcard" data-example={key} onClick={() => void openExample(key)}><b>{t(`example-${key}`)}</b><small>{t(`example-${key}-text`)}</small></button>}</For>
      </div>
    </section>
  );
}

function Tutorial() {
  return (
    <section class="tutorial">
      <div><h2>{t("tutorial")}</h2><p>{t("tutorial-text")}</p></div>
      <span class="tutorial__go">
        <button type="button" class="button button--primary" data-tutorial="" onClick={() => void tutorial()}>{t("tutorial-start")}</button>
        <button type="button" class="button" onClick={() => go("learn")}>{t("tutorial-all")}</button>
      </span>
    </section>
  );
}

const LESSONS = [1, 2, 3, 4, 5, 6, 7];

export function Learn() {
  // read when the page is shown: a lesson is marked inside its editor
  const done = finished();
  return (
    <div class="page page--narrow">
      <header class="page__head"><h1>{t("learn")}</h1></header>
      <p class="lead">{t("learn-lead")}</p>
      <ol class="lessons">
        <For each={LESSONS}>
          {(n) => (
            <li data-done={done.includes(n) ? "" : undefined}>
              <span class="lessons__n">{done.includes(n) ? "✓" : n}</span>
              <div><b>{t(`lesson-${n}`)}</b><small>{t(`lesson-${n}-text`)}</small></div>
              <button type="button" class={["button", { "button--primary": !done.includes(n) && LESSONS.find((x) => !done.includes(x)) === n }]} data-lesson={n} onClick={() => void tutorial(n)}>{t(done.includes(n) ? "lesson-again" : "lesson-start")}</button>
            </li>
          )}
        </For>
      </ol>
    </div>
  );
}

export function Help() {
  return (
    <div class="page page--narrow">
      <header class="page__head"><h1>{t("help")}</h1></header>
      <Tutorial />
      <For each={["what", "rehearse", "files", "keys"]}>{(part) => <section class="provider"><h2>{t(`help-${part}`)}</h2><p class="lead">{t(`help-${part}-text`)}</p></section>}</For>
      <Examples />
    </div>
  );
}

export function Home() {
  const [text, setText] = createSignal("");
  const found = () => matching(projects(), text());
  return (
    <div class="page">
      {/* until the guide has been seen once, the first thing to find */}
      <Show when={localStorage.getItem("sam-guide-seen-2") !== "1"}><Tutorial /></Show>
      <Show
        when={projects().length}
        fallback={
          <div class="welcome">
            <h1>{t("first-title")}</h1>
            <p>{t("first-lead")}</p>
            <div><Start /></div>
            <Examples />
          </div>
        }
      >
        <header class="page__head">
          <h1>{t("your-projects")}</h1>
          <label class="search"><Icon name="search" /><input placeholder={t("search-by")} aria-label={t("search-projects")} value={text()} onInput={(e) => setText(e.currentTarget.value)} /></label>
          <Start />
        </header>
        <Show when={found().length} fallback={<p class="none">{t("no-match", { text: text() })}</p>}>
          <div class="cards">
            <For each={found()}>
              {(p) => (
                <button type="button" class="pcard" onClick={() => openProject(p.id)}>
                  <Tile project={p} />
                  <b>{p.name}</b>
                  <small>{p.agents === undefined ? p.folder : `${p.folder} · ${t("agents", { count: p.agents })}`}</small>
                  <small>{p.missing ? t("missing-short") : p.running ? t("running") : t("opened", { when: when(p.openedAt) })}</small>
                </button>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </div>
  );
}

// shown once its fonts and first layout are in place, so it does not rearrange itself in view
function ready(frame: HTMLIFrameElement): void {
  const inside = frame.contentWindow!;
  inside.addEventListener("keydown", (key) => { if ((key.ctrlKey || key.metaKey) && key.shiftKey && key.code.startsWith("Digit")) shortcut(key); });
  void inside.document.fonts.ready.then(() => inside.requestAnimationFrame(() => (frame.dataset.ready = "")));
}

const asked = (id: string) => {
  const from = example();
  return from?.path === id ? `&example=${from.key}&agent=${from.agent}` : "";
};

/** The flow editor of each project, with its own page so its layout and shortcuts stay its own. */
export function Editors() {
  const shown = () => (page() === "project" && current() ? editorId(current()!, front(current()!)) : null);
  const list = createMemo<string[]>((before) => editors(before ?? [], shown(), ran()));
  return (
    <>
      <Show when={page() === "project" && current()}><FlowTabs folder={current()!} /></Show>
      <For each={list()}>
        {(id) => {
          const [folder, name] = id.split("\n") as [string, string];
          // set once: a new address would load the frame again, and lose its run
          const src = untrack(() => `editor.html?project=${encodeURIComponent(folder)}${name ? `&flow=${encodeURIComponent(name)}` : asked(folder)}${takeGuide(folder)}`);
          return <iframe class="editor-frame" hidden={shown() !== id} onLoad={(e) => ready(e.currentTarget)} title={t("flow-editor")} src={src} />;
        }}
      </For>
    </>
  );
}

export function Keys() {
  // what is being asked: a key to add (`OpenAI`), one to replace (`OpenAI/Work`) or to remove (`-OpenAI/Work`)
  const [asking, setAsking] = createSignal<string | null>(null);
  const defaultOf = (p: Provider) => (p.profiles.some((x) => x.name === p.main) ? p.main : p.profiles[0]?.name);
  const change = (name: string, to: (p: Provider) => Provider) => keepProfiles(providers().map((p) => (p.name === name ? to(p) : p)));
  const remove = async (provider: string, profile: Profile) => {
    try {
      await backend.removeKey(profile.var);
    } catch (error) {
      return say(String(error));
    }
    change(provider, (p) => ({ ...p, profiles: p.profiles.filter((x) => x.name !== profile.name) }));
    setAsking(null);
    say(t("key-removed", { provider, profile: profile.name }));
  };
  // `replacing` is the profile whose key changes; otherwise a new one is added
  const save = async (e: SubmitEvent, provider: string, replacing?: Profile) => {
    e.preventDefault();
    const fields = e.currentTarget as HTMLFormElement;
    const value = fields.querySelector<HTMLInputElement>("input[type=password]")!.value.trim();
    const typed = fields.querySelector<HTMLInputElement>("input[name=profile]")?.value;
    const found = providers().find((p) => p.name === provider)!;
    const next = replacing ? found.profiles : addProfile(found.profiles, typed, found.env!);
    if (!next) return say(t("key-exists", { name: typed!.trim() }));
    if (!value) return;
    try {
      await backend.saveKey(replacing?.var ?? next.at(-1)!.var, value);
    } catch (error) {
      return say(String(error));
    }
    change(provider, (p) => ({ ...p, profiles: next }));
    setAsking(null);
    say(t("key-saved"));
  };
  const form = (provider: string, named: boolean, replacing?: Profile) => (
    <form class="add" onSubmit={(e) => save(e, provider, replacing)}>
      <Show when={named}><input name="profile" placeholder={t("profile-name")} aria-label={t("profile-name")} required /></Show>
      <input type="password" placeholder={t("provider-key", { provider })} aria-label={t("provider-key", { provider })} autocomplete="off" required ref={(el) => setTimeout(() => !named && el.focus(), 0)} />
      <button type="submit" class="button button--primary">{t("save")}</button>
      <button type="button" class="button" onClick={() => setAsking(null)}>{t("cancel")}</button>
    </form>
  );
  return (
    <div class="page page--narrow">
      <header class="page__head"><h1>{t("keys")}</h1></header>
      <p class="lead">{t("keys-lead")}</p>
      <section class="provider">
        <h2>{t("agents-here")}<button type="button" class="link" onClick={detect}>{t("agents-again")}</button></h2>
        <Show when={agents()} fallback={<p class="lead">{t("agents-looking")}</p>}>
          <For each={agents()}>{(a) => (
            <div class="found__one" data-state={agentState(a)}>
              <AgentMark id={a.id} /><b>{AGENT_NAMES[a.id]}</b><code>{a.version ?? ""}</code>
              <em>{agentState(a) === "agent-missing" ? t("agent-install", { site: AGENT_SITES[a.id] }) : t(agentState(a))}</em>
            </div>
          )}</For>
        </Show>
      </section>
      <For each={providers()} keyed={false}>
        {(p) => (
          <section class="provider" style={{ "--tile": `var(--hue-${p().hue})` }}>
            <h2><AgentMark id={brandOf(p().name)} />{p().name}<small>{t(p().own ? "own-sign-in" : p().profiles.length ? "ready" : "missing")}</small></h2>
            <Show when={!p().own}>
              <For each={p().profiles}>
                {(profile) => (
                  <>
                    <div class="profile">
                      <label>
                        <Show when={p().profiles.length > 1}><input type="radio" name={p().name} checked={defaultOf(p()) === profile.name} onChange={() => change(p().name, (x) => ({ ...x, main: profile.name }))} /></Show>
                        <b>{profile.name}</b><code>••••••••••••</code>
                      </label>
                      <Show when={p().profiles.length > 1 && defaultOf(p()) === profile.name}><em>{t("default")}</em></Show>
                      <button type="button" class="link profile__first" aria-label={t("replace-label", { provider: p().name, profile: profile.name })} onClick={() => setAsking(`${p().name}/${profile.name}`)}>{t("replace")}</button>
                      <button type="button" class="link" aria-label={t("remove-label", { provider: p().name, profile: profile.name })} onClick={() => setAsking(`-${p().name}/${profile.name}`)}>{t("remove")}</button>
                    </div>
                    <Show when={asking() === `${p().name}/${profile.name}`}>{form(p().name, false, profile)}</Show>
                    <Show when={asking() === `-${p().name}/${profile.name}`}>
                      <div class="add"><span>{t("remove-ask", { provider: p().name, profile: profile.name })}</span><button type="button" class="button button--danger" onClick={() => remove(p().name, profile)}>{t("remove-key")}</button><button type="button" class="button" onClick={() => setAsking(null)}>{t("keep")}</button></div>
                    </Show>
                  </>
                )}
              </For>
              <Show when={asking() === p().name} fallback={<button type="button" class="link" onClick={() => setAsking(p().name)}>{t(p().profiles.length ? "add-profile" : "add-key")}</button>}>
                {form(p().name, p().profiles.length > 0)}
              </Show>
            </Show>
          </section>
        )}
      </For>
    </div>
  );
}

export function NewProject() {
  const [name, setName] = createSignal("");
  const [folder, setFolder] = createSignal("");
  const [places, setPlaces] = createSignal<string[]>([]);
  const [taken, setTaken] = createSignal<string[]>([]);
  const [busy, setBusy] = createSignal(false);
  // where projects already are, and the usual place
  void backend.defaultFolder().then((usual) => {
    const known = projects().map((p) => p.id.slice(0, Math.max(p.id.lastIndexOf("/"), p.id.lastIndexOf("\\"))));
    setPlaces([...new Set([usual, ...known])].slice(0, 3));
    setFolder(usual);
  });
  createEffect(folder, (parent) => {
    if (parent) void backend.folderNames(parent).then(setTaken, () => setTaken([]));
  });
  const problem = () => (name() ? nameProblem(name().trim()) : null);
  const final = () => freeName(name().trim(), taken());
  const shown = (path: string) => short(path, home());
  const choose = async () => {
    const picked = await backend.pickFolder();
    if (!picked) return;
    setPlaces((all) => (all.includes(picked) ? all : [...all, picked]));
    setFolder(picked);
  };
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const wanted = name().trim();
    if (nameProblem(wanted) || !folder() || busy()) return;
    setBusy(true);
    await create(wanted, folder());
    setBusy(false);
  };
  return (
    <div class="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) closeDialog(); }}>
      <Layer close={closeDialog} modal />
      <form class="dialog" role="dialog" aria-label={t("new-project")} onSubmit={submit}>
        <h2>{t("new-project")}</h2>
        <label>{t("name")}<input ref={(el) => setTimeout(() => el.focus())} placeholder="release-notes" value={name()} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <div class="where">{t("location")}
          <span><For each={places()}>{(f) => <button type="button" class="button" title={f} aria-pressed={folder() === f ? "true" : "false"} onClick={() => setFolder(f)}>{shown(f)}</button>}</For><button type="button" class="button" onClick={choose}>{t("choose-folder")}</button></span>
        </div>
        <p class="hint" data-warn={problem() || (name() && final() !== name().trim()) ? "" : undefined}>
          {problem() ? t(problem()!) : !name() ? t("project-is") : final() !== name().trim() ? t("will-rename", { wanted: name().trim(), name: final() }) : t("creates", { path: `${shown(folder())}/${final()}` })}
        </p>
        <footer><button type="button" class="button" onClick={() => closeDialog()}>{t("cancel")}</button><button type="submit" class="button button--primary" disabled={!name().trim() || !!problem() || !folder() || busy()}>{t("create")}</button></footer>
      </form>
    </div>
  );
}

export function Settings() {
  return (
    <div class="page page--narrow">
      <header class="page__head"><h1>{t("settings")}</h1></header>
      <section class="provider">
        <h2>{t("language")}</h2>
        <div class="choice" role="group" aria-label={t("language")}>
          <For each={LANGUAGES}>{([id, label]) => <button type="button" class="button" lang={id} aria-pressed={language() === id ? "true" : "false"} onClick={() => setLanguage(id)}>{label}</button>}</For>
        </div>
        <p class="lead">{t("language-note")}</p>
      </section>
      <section class="provider">
        <h2>{t("layout")}</h2>
        <div class="choice" role="group" aria-label={t("layout")}>
          <For each={LAYOUTS}>{(id, i) => <button type="button" class="button" aria-pressed={variant() === id ? "true" : "false"} aria-keyshortcuts={`Control+Shift+${i() + 1}`} onClick={() => setLayout(id)}>{t(`layout-${id}`)}<kbd>Ctrl Shift {i() + 1}</kbd></button>}</For>
        </div>
      </section>
      <section class="provider">
        <h2>{t("updates")}</h2>
        <div class="choice" role="group" aria-label={t("updates")}>
          <button type="button" class="button" aria-pressed={checks() ? "true" : "false"} onClick={() => setChecks(true)}>{t("updates-on")}</button>
          <button type="button" class="button" aria-pressed={checks() ? "false" : "true"} onClick={() => setChecks(false)}>{t("updates-off")}</button>
        </div>
        <p class="lead">{t("updates-note")}</p>
      </section>
      <Show when={backend.demo}>
      <section class="provider">
        <h2>{t("first-run")}</h2>
        <div class="choice"><button type="button" class="button" onClick={() => (location.search = location.search.includes("empty") ? "" : "empty")}>{t(location.search.includes("empty") ? "first-run-leave" : "first-run-see")}</button></div>
        <p class="lead">{t("first-run-note")}</p>
      </section>
      </Show>
    </div>
  );
}
