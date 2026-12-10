import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#070b12",
          900: "#0b111b",
          850: "#0f1724",
          800: "#131d2d",
          700: "#1b2a40",
          600: "#28405e",
        },
        lime: {
          300: "#d6ff5f",
          400: "#c2f23c",
          500: "#a8d92a",
        },
        cyan: {
          300: "#7ce7ff",
          400: "#3dd6f5",
        },
        coral: {
          400: "#ff7a6e",
          500: "#f2544b",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        glow: "0 0 40px rgba(194, 242, 60, 0.14)",
        panel: "0 24px 80px rgba(0, 0, 0, 0.35)",
      },
      backgroundImage: {
        grid: "linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)",
      },
      backgroundSize: {
        grid: "48px 48px",
      },
    },
  },
  plugins: [],
};

export default config;
