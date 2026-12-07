// SDK officiel, version figee ; aucun bundler requis pour GitHub Pages.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onIdTokenChanged, GoogleAuthProvider, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, doc, onSnapshot, runTransaction, serverTimestamp, getDocFromServer } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
export function connect(config, callbacks) {
  const app = initializeApp(config);
  const auth = getAuth(app), db = getFirestore(app), ref = doc(db, 'ais', 'dashboard');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  onIdTokenChanged(auth, callbacks.auth, callbacks.error);
  onSnapshot(ref, {includeMetadataChanges:true}, snapshot => {
    // L'interface ne considere une ecriture comme reussie qu'apres confirmation serveur.
    if(snapshot.metadata.hasPendingWrites) return;
    callbacks.data(snapshot.exists() ? snapshot.data() : null, snapshot.metadata.fromCache);
  }, callbacks.error);
  return {
    login: () => signInWithPopup(auth,provider),
    async checkAdmin() {
      // Une lecture autorisee reussit meme si le document n'existe pas.
      // Aucun e-mail administrateur n'est embarque dans le site public.
      try {
        await getDocFromServer(doc(db,'ais','adminAccess'));
        return true;
      } catch(err) {
        if(err.code === 'permission-denied') return false;
        throw err;
      }
    },
    logout: () => signOut(auth),
    async write(state, expectedRevision) {
      return runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        const current = snap.exists() ? snap.data().revision : 0;
        if(current !== expectedRevision) throw Error('Les données ont changé depuis votre dernière consultation. Vérifiez le nouveau relevé puis réessayez.');
        const revision = current + 1;
        tx.set(ref,{...state,revision,updatedAt:serverTimestamp()});
        return revision;
      });
    }
  };
}
