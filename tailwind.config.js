/** @type {import('tailwindcss').Config} */
// 主题色走 CSS 变量（globals.css 三套 [data-theme]），商家后台切换全站生效
module.exports = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: { colors: {
    brand: "rgb(var(--pm-brand) / <alpha-value>)",
    gold: "rgb(var(--pm-gold) / <alpha-value>)",
    cream: "rgb(var(--pm-cream) / <alpha-value>)",
  } } },
  plugins: []
};
