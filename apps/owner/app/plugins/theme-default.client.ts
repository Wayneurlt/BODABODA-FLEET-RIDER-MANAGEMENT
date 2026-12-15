/**
 * Owner app opens in light mode unless the user picked something else
 * (More → Appearance, the account menu, or the top-bar sun/moon button).
 * Light reads best outdoors on phones, which is where most owners work.
 */
export default defineNuxtPlugin({
  name: 'owner-theme-default',
  setup() {
    const theme = useTheme();
    if (!localStorage.getItem('bm.theme')) {
      theme.preference.value = 'light';
      theme.apply();
    }
  },
});
