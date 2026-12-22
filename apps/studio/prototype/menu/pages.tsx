import { For, Show, createSignal } from "solid-js";
import { projectNameProblem } from "../../src/domain/project";
import { Icon, Tile } from "./parts";
import { addProfile, ago, freeName, matching, type Profile } from "./projects";
import { create, current, openFolder, openProject, projects, providers, say, setCreating, setProviders, takenIn } from "./state";

const EXAMPLES = [["Tour of every node", "Agents, checks, branches and loops. A dry run needs no keys."], ["A live run", "Two Groq models and Claude Code."], ["A release gate", "A longer pipeline of agents and checks."]];

function Start() {
  return (
    <>
      <button type="button" class="button button--primary" onClick={() => setCreating(true)}><Icon name="plus" />New project</button>
      <button type="button" class="button" onClick={openFolder}><Icon name="folder" />Open folder…</button>
    </>
  );
}

function Examples(props: { first?: boolean }) {
  return (
    <>
      <h2>Start from an example</h2>
      <div class="cards">
        <For each={EXAMPLES}>
          {([title, note], i) => (
            <button type="button" class="pcard" onClick={() => say(`This prototype does not open “${title}”.`)}>
              <Show when={props.first && i() === 0}><em class="starthere">Start here</em></Show>
              <b>{title}</b><small>{note}</small>
            </button>
          )}
        </For>
      </div>
    </>
  );
}

export function Home() {
  const [text, setText] = createSignal("");
  const found = () => matching(projects(), text());
  return (
    <div class="page">
      <Show
        when={projects().length}
        fallback={
          <>
            <div class="welcome">
              <h1>Create your first project</h1>
              <p>A project is a folder with your flow of AI agents inside.</p>
              <div><Start /></div>
            </div>
            <Examples first />
          </>
        }
      >
        <header class="page__head">
          <h1>Your projects</h1>
          <label class="search"><Icon name="search" /><input placeholder="Search by name or folder" aria-label="Search projects" value={text()} onInput={(e) => setText(e.currentTarget.value)} /></label>
          <Start />
        </header>
        <Show when={found().length} fallback={<p class="none">No project matches “{text()}”.</p>}>
          <div class="cards">
            <For each={found()}>
              {(p) => (
                <button type="button" class="pcard" onClick={() => openProject(p.id)}>
                  <Tile project={p} />
                  <b>{p.name}</b>
                  <small>{p.folder} · {p.agents} {p.agents === 1 ? "agent" : "agents"}</small>
                  <small>{p.running ? "Running…" : `Opened ${ago(p.minutesAgo)}`}</small>
                </button>
              )}
            </For>
          </div>
        </Show>
        <Examples />
      </Show>
    </div>
  );
}

/** The flow editor of the project, with its own page so its layout and shortcuts stay its own. */
export function ProjectPage() {
  return (
    <Show when={current()} keyed>
      {(id) => <iframe class="editor-frame" title="Flow editor" src={`editor.html?project=${encodeURIComponent(id)}`} />}
    </Show>
  );
}

export function Keys() {
  const [main, setMain] = createSignal<Record<string, string>>({ OpenAI: "Personal", Groq: "Personal" });
  // what is being asked: a key to add (`OpenAI`), one to replace (`OpenAI/Work`) or to remove (`-OpenAI/Work`)
  const [asking, setAsking] = createSignal<string | null>(null);
  const defaultOf = (name: string, profiles: Profile[]) => (profiles.some((x) => x.name === main()[name]) ? main()[name] : profiles[0]?.name);
  const remove = (provider: string, profile: string) => {
    setProviders((all) => all.map((p) => (p.name === provider ? { ...p, profiles: p.profiles.filter((x) => x.name !== profile) } : p)));
    setAsking(null);
    say(`Removed the ${provider} key “${profile}”.`);
  };
  // `replacing` names the profile whose key changes; otherwise a new one is added
  const save = (e: SubmitEvent, provider: string, replacing: boolean) => {
    e.preventDefault();
    if (!replacing) {
      const typed = (e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>("input[name=profile]")?.value;
      const next = addProfile(providers().find((p) => p.name === provider)!.profiles, typed);
      if (!next) return say(`“${typed!.trim()}” already exists. Use “Replace key” on it.`);
      setProviders((all) => all.map((p) => (p.name === provider ? { ...p, profiles: next } : p)));
    }
    setAsking(null);
    say("Saved. This prototype keeps no real key.");
  };
  const form = (provider: string, named: boolean, replacing = false) => (
    <form class="add" onSubmit={(e) => save(e, provider, replacing)}>
      <Show when={named}><input name="profile" placeholder="Profile name" aria-label="Profile name" required /></Show>
      <input type="password" placeholder={`${provider} API key`} aria-label={`${provider} API key`} autocomplete="off" required ref={(el) => setTimeout(() => !named && el.focus(), 0)} />
      <button type="submit" class="button button--primary">Save</button>
      <button type="button" class="button" onClick={() => setAsking(null)}>Cancel</button>
    </form>
  );
  return (
    <div class="page page--narrow">
      <header class="page__head"><h1>API keys</h1></header>
      <p class="lead">One key per provider is enough; add profiles if you need more. Keys are kept in your system keychain, never in your project files.</p>
      <For each={providers()} keyed={false}>
        {(p) => (
          <section class="provider" style={{ "--tile": `var(--hue-${p().hue})` }}>
            <h2><i />{p().name}<small>{p().own ? "Uses its own sign-in" : p().profiles.length ? "Ready" : "Missing"}</small></h2>
            <Show when={!p().own}>
              <For each={p().profiles}>
                {(profile) => (
                  <>
                    <div class="profile">
                      <label>
                        <Show when={p().profiles.length > 1}><input type="radio" name={p().name} checked={defaultOf(p().name, p().profiles) === profile.name} onChange={() => setMain({ ...main(), [p().name]: profile.name })} /></Show>
                        <b>{profile.name}</b><code>••••••••••••</code>
                      </label>
                      <Show when={p().profiles.length > 1 && defaultOf(p().name, p().profiles) === profile.name}><em>Default</em></Show>
                      <button type="button" class="link profile__first" aria-label={`Replace the ${p().name} key ${profile.name}`} onClick={() => setAsking(`${p().name}/${profile.name}`)}>Replace key</button>
                      <button type="button" class="link" aria-label={`Remove the ${p().name} key ${profile.name}`} onClick={() => setAsking(`-${p().name}/${profile.name}`)}>Remove</button>
                    </div>
                    <Show when={asking() === `${p().name}/${profile.name}`}>{form(p().name, false, true)}</Show>
                    <Show when={asking() === `-${p().name}/${profile.name}`}>
                      <div class="add"><span>Remove the {p().name} key “{profile.name}” from your keychain? Agents using it will stop working.</span><button type="button" class="button button--danger" onClick={() => remove(p().name, profile.name)}>Remove key</button><button type="button" class="button" onClick={() => setAsking(null)}>Keep it</button></div>
                    </Show>
                  </>
                )}
              </For>
              <Show when={asking() === p().name} fallback={<button type="button" class="link" onClick={() => setAsking(p().name)}>{p().profiles.length ? "Add another profile" : "Add key"}</button>}>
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
  const [folder, setFolder] = createSignal("~/Projects");
  const problem = () => (name() ? projectNameProblem(name().trim()) : null);
  const final = () => freeName(name().trim(), takenIn(folder()));
  const [places, setPlaces] = createSignal(["~/Projects", "~/Work"]);
  const choose = () => { const picked = "~/Documents"; setPlaces((all) => (all.includes(picked) ? all : [...all, picked])); setFolder(picked); say("This prototype has no folder picker: it chose ~/Documents."); };
  return (
    <div class="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) setCreating(false); }}>
      <form class="dialog" role="dialog" aria-label="New project" onSubmit={(e) => { e.preventDefault(); const n = name().trim(); if (!projectNameProblem(n)) create(n, folder()); }}>
        <h2>New project</h2>
        <label>Name<input ref={(el) => setTimeout(() => el.focus())} placeholder="release-notes" value={name()} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <div class="where">Location
          <span><For each={places()}>{(f) => <button type="button" class="button" aria-pressed={folder() === f ? "true" : "false"} onClick={() => setFolder(f)}>{f}</button>}</For><button type="button" class="button" onClick={choose}>Choose folder…</button></span>
        </div>
        <p class="hint" data-warn={problem() || (name() && final() !== name().trim()) ? "" : undefined}>
          {problem() ?? (!name() ? "A project is a folder with your flow inside." : final() !== name().trim() ? `“${name().trim()}” already exists. It will be created as “${final()}”.` : `Creates ${folder()}/${final()}`)}
        </p>
        <footer><button type="button" class="button" onClick={() => setCreating(false)}>Cancel</button><button type="submit" class="button button--primary" disabled={!name().trim() || !!problem()}>Create</button></footer>
      </form>
    </div>
  );
}
