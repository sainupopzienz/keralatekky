/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#faf8f4',
        card: '#ffffff',
        ink: { DEFAULT: '#17201c', soft: '#4b5650', mute: '#7a847e' },
        line: '#e8e4db',
        forest: {
          50: '#eef5f1',
          100: '#d9e9e1',
          500: '#2f7d66',
          600: '#1f6652',
          700: '#17594a',
          800: '#134e3f',
          900: '#0d3a2f',
        },
        amber: { soft: '#fbf0d9', ink: '#7a5412' },
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'Times New Roman', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        lift: '0 1px 2px rgba(23,32,28,.04), 0 8px 24px -12px rgba(23,32,28,.18)',
      },
    },
  },
  plugins: [],
};
