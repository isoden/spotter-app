/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{ts,tsx}', './public/**/*.js'],
  theme: {
    extend: {
      colors: {
        bg: '#0d1117',
        panel: '#161b22',
        bd: '#30363d',
        muted: '#8b949e',
        accent: '#2f81f7',
        ok: '#3fb950',
        warn: '#d29922',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Hiragino Sans',
          'Noto Sans JP',
          'sans-serif',
        ],
      },
    },
  },
}
