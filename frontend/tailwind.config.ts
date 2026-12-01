import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: "#2E1E0B",
          deep: "#5C4018",
          sand: "#DFC39D",
          cream: "#F4E4CC",
          gold: "#E5C78B",
          bronze: "#C69C53",
        },
      },
    },
  },
  plugins: [],
};

export default config;
