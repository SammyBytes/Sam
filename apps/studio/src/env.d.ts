declare module "*.css";
declare module "*.ftl" {
  const text: string;
  export default text;
}

interface Window {
  /** The menu renames the flow of an editor from its tab. */
  studioRename?: (name: string) => void;
}
