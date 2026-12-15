declare module '#app' {
  interface PageMeta {
    /** Sub-screen title shown in the rider header instead of the greeting. */
    title?: string;
    /** Show a back button; a path, or true for history back. */
    back?: string | boolean;
  }
}

export {};
