import type { Config } from 'tailwindcss'

const config: Config = {
    content: [
        './pages/**/*.{js,ts,jsx,tsx,mdx}',
        './components/**/*.{js,ts,jsx,tsx,mdx}',
        './app/**/*.{js,ts,jsx,tsx,mdx}',
    ],
    theme: {
        extend: {
            fontFamily: {
                sans: ['var(--font-ibm-arabic)', 'var(--font-inter)', 'system-ui', '-apple-system', 'sans-serif'],
                // Use Inter proportional tabular numerals instead of slashed-zero Consolas monospace
                mono: ['var(--font-inter)', 'var(--font-ibm-arabic)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
            },
        },
    },
    plugins: [],
}
export default config
