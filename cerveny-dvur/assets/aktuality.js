// Stránka Aktuality – hlavička a patička resortu; samotné aktuality vykresluje ../assets/aktuality/aktuality.js
(async () => {
  const N = await CD.load('nastaveni');
  CD.footer(N); CD.header(); CD.reveal();
})();
