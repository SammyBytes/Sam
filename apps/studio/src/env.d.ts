declare module "*.css";
declare module "*.ftl" {
  const text: string;
  export default text;
}

declare module "*.webp" {
  const path: string;
  export default path;
}
