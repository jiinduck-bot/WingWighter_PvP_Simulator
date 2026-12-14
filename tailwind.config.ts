import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)",
        panel: "var(--panel)",
        panel2: "var(--panel2)",
        line: "var(--line)",
        line2: "var(--line2)",
        ink: "var(--ink)",
        ink2: "var(--ink2)",
        dim: "var(--dim)",
        amber: "var(--amber)",
        cyan: "var(--cyan)",
        good: "var(--good)",
        bad: "var(--bad)",
      },
    },
  },
  plugins: [],
};

export default config;
