/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        command: {
          50: '#edf6f9',
          100: '#d6ecf3',
          200: '#b0dce8',
          400: '#5ba8bf',
          500: '#3797b2',
          600: '#2e859e',
          700: '#246c82',
          800: '#19293a',
          900: '#132030',
          950: '#0f1a26',
        },
        calm: {
          canvas: '#eef2f6',
          border: '#dce3ec',
          chrome: '#0f1a26',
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
