/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        civic: {
          50: '#ecf6f6',
          100: '#d4eceb',
          200: '#aee0dd',
          300: '#7bcac6',
          400: '#3ea8a4',
          500: '#0d9488',
          600: '#0f766e',
          700: '#115e59',
          800: '#123842',
          900: '#0e222b',
          950: '#091820',
        },
        calm: {
          canvas: '#f2f6f7',
          border: '#dce6e9',
          chrome: '#0e222b',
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
