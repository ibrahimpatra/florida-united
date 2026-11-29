/**
 * Finds a user by email without caring about capital letters ("Ali@x.com" typed on a phone must find "ali@x.com").
 * New accounts are stored in lower case, so the first query almost always answers. Accounts made before that may have been saved with the
 * capitals the customer typed: only when the lower-case search finds nothing and the typed text differs do we try it as typed (one more read).
 */
export async function findUserByEmail(db: FirebaseFirestore.Firestore, email: string): Promise<FirebaseFirestore.QueryDocumentSnapshot | null> {
  const typed = String(email || '').trim(); const lower = typed.toLowerCase();
  if (!lower) return null;
  const a = await db.collection('users').where('email', '==', lower).limit(1).get();
  if (!a.empty) return a.docs[0];
  if (typed !== lower) { const b = await db.collection('users').where('email', '==', typed).limit(1).get(); if (!b.empty) return b.docs[0]; }
  return null;
}
