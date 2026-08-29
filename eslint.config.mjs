import nextVitals from "eslint-config-next/core-web-vitals";

const breachWiseConfig = {
  rules: {
    // Existing interactive simulator components intentionally initialize client state in effects.
    "react-hooks/set-state-in-effect": "off",
    "react-hooks/preserve-manual-memoization": "off",
  },
};

const config = [
  ...nextVitals,
  breachWiseConfig,
  {
    ignores: ["node_modules/**", ".next/**", "out/**", "build/**"],
  },
];

export default config;
