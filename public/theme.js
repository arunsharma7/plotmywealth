// Runs before the first paint. An iPhone takes the color behind its clock from the first page it draws,
// so the page may not start light and turn dark a moment later. ThemeContext.tsx takes over from here.
(function () {
  var read = function (key) {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  var appearance = read('plotmywealth_appearance');
  var dark = appearance === 'dark' || (appearance !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var theme = (read('plotmywealth_theme') === 'chalk' ? 'chalk' : 'notebook') + (dark ? '_dark' : '');
  var grounds = { notebook: '#F6F1E7', notebook_dark: '#171511', chalk: '#FFFFFF', chalk_dark: '#15211C' };
  var root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').setAttribute('content', grounds[theme]);
})();
