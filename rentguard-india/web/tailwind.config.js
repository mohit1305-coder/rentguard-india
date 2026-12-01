export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#101a33', paper: '#eef1f6', line: '#d5dbe7', bond: '#2f4bd8', 'bond-dark': '#2339ad',
        turmeric: '#f2b01e', mint: '#17906a', brick: '#c23b32', slate2: '#5b6785',
      },
      fontFamily: { display: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'], sans: ['"Instrument Sans"', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};
