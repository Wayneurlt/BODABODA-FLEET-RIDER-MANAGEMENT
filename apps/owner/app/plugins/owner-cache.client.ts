/** Wipe the owner's saved screen copies (useOwnerCache) whenever the user signs out or the session ends. */
export default defineNuxtPlugin(() => {
  const auth = useAuthStore();
  watch(
    () => auth.user?.id,
    (now, before) => {
      if (before && !now) clearOwnerCache();
    },
  );
});
