import js from "@eslint/js";
import globals from "globals";

export default [
    {
        files: ["static/js/**/*.js"],

        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "script",

            globals: {
                ...globals.browser,
                L: "readonly"
            },
        },

        rules: {
            ...js.configs.recommended.rules,
        },
    },
];

