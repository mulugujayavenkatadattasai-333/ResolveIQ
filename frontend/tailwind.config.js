/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        surface: {
          canvas: '#F7F7F5',
          card: '#FFFFFF',
          subtle: '#F1F2EF',
          border: '#E4E5E1',
          borderStrong: '#D2D4CE',
        },
        sidebar: {
          bg: '#161A1D',
          hover: '#21272B',
          active: '#283035',
          border: '#2A3136',
          text: '#C8CFD4',
          muted: '#8A949C',
        },
        brand: {
          primary: '#1E5645',
          primaryHover: '#174436',
          primaryLight: '#EBF3F0',
          primaryBorder: '#BBD7CD',
        },
        ink: {
          primary: '#181A1B',
          secondary: '#52585E',
          muted: '#7B8289',
        },
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(16, 24, 40, 0.04)',
        sm: '0 1px 3px 0 rgba(16, 24, 40, 0.06), 0 1px 2px -1px rgba(16, 24, 40, 0.04)',
      },
    },
  },
  plugins: [],
};

