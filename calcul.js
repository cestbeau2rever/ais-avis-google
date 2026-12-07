/* Calcul entier : moyenne affichee arrondie au dixieme, notes entieres 1-5.
   Hypothese : arrondi au plus proche, demi-dixieme vers le haut. */
(function(root){
  function estimate(n, rating){
    if (!Number.isSafeInteger(n) || n < 1 || n > 100000000 || !Number.isFinite(rating) || rating < 1 || rating > 5) return null;
    const r = Math.round(rating * 10);
    if (Math.abs(rating * 10 - r) > 1e-7) return null;
    const low = Math.max(n, Math.ceil(n * (2*r-1)/20));
    const high = Math.min(5*n, Math.ceil(n * (2*r+1)/20)-1);
    if (low > high) return null;
    if (r === 50) return {done:true, target:5};
    const t = 2*r+1; // seuil d'arrondi suivant, exprime en vingtiemes
    const required = sum => Math.max(0, Math.ceil((t*n-20*sum)/(100-t)));
    const central = Math.max(low, Math.min(high, Math.round(n*r/10)));
    return {done:false, target:(r+1)/10, threshold:t/20, estimate:required(central), min:required(high), max:required(low)};
  }
  if (typeof module !== 'undefined') module.exports = estimate;
  else root.estimateReviews = estimate;
})(typeof window !== 'undefined' ? window : globalThis);
