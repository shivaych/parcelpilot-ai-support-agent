/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        // Deep ink/navy neutral scale — the app shell and text ladder.
        ink: {
          50: "#f6f7f9",
          100: "#ebedf1",
          200: "#d3d8e0",
          300: "#a9b2c1",
          400: "#7c869a",
          500: "#5c6579",
          600: "#454d5f",
          700: "#333a4a",
          800: "#20242f",
          900: "#151821",
          950: "#0c0e14",
        },
        // Burnt-orange accent — parcel/freight energy, not generic SaaS indigo.
        accent: {
          50: "#fdf3ee",
          100: "#fbe3d4",
          200: "#f5c4a3",
          300: "#eea06c",
          400: "#e17c3e",
          500: "#c85f22",
          600: "#a84a18",
          700: "#873a15",
          800: "#6b2f15",
          900: "#582a16",
        },
        success: { 50: "#eef8f0", 500: "#2f8f4e", 700: "#1f6337" },
        warning: { 50: "#fbf3e4", 500: "#b3781a", 700: "#7a5210" },
        danger: { 50: "#fbecec", 500: "#c23a3a", 700: "#8f2626" },
        info: { 50: "#eef4f8", 500: "#3576a3", 700: "#245273" },
      },
      boxShadow: {
        panel: "0 1px 2px 0 rgb(12 14 20 / 0.04), 0 1px 1px 0 rgb(12 14 20 / 0.03)",
      },
    },
  },
  plugins: [],
};
