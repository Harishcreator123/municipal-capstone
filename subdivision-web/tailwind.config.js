/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        field: {
          50: '#ecf6f3',
          100: '#d2ebe3',
          200: '#a9d9ca',
          400: '#3ba68e',
          500: '#0d9488',
          600: '#158068',
          700: '#116b57',
          800: '#10493e',
          900: '#0e342d',
          950: '#0d2420',
        },
        calm: {
          canvas: '#f2f6f5',
          border: '#d9e6e2',
          chrome: '#0d2420',
        },
      },
      boxShadow: {
        calm: '0 1px 3px rgba(15, 26, 38, 0.04), 0 4px 14px rgba(15, 26, 38, 0.03)',
        'calm-hover': '0 4px 12px rgba(15, 26, 38, 0.07), 0 8px 22px rgba(15, 26, 38, 0.04)',
      },
    },
  },
  plugins: [],
};
