import { initializeApp, deleteApp } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  inMemoryPersistence,
  setPersistence,
  signOut,
  updateProfile as updateAuthProfile,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db, firebaseConfig } from "./firebase";
import { authErrorMessage } from "./authErrors";

// ---------------------------------------------------------
// Modelo no Firestore
//
// profiles/{uid}                     → perfil (name, role, avatarUrl, waterGoalMl…)
// profiles/{uid}/workouts/{id}       → treinos (ver workoutsApi)
// profiles/{uid}/sessions/{id}       → sessões executadas + séries (ver sessionsApi)
// profiles/{uid}/water_logs/{id}     → registros de água (ver waterApi)
// exercises/{id}                     → biblioteca compartilhada de exercícios
//
// Acesso controlado por firestore.rules: cada usuário lê/escreve só a própria
// árvore; quem tem role = "admin" lê/escreve a de todos.
// ---------------------------------------------------------

export type Profile = {
  id: string;
  name: string;
  role: "user" | "admin";
  avatarUrl: string | null;
  createdAt: string;
};

export const profileRef = (userId: string) => doc(db, "profiles", userId);

function mapProfile(id: string, data: any): Profile {
  return {
    id,
    name: data?.name ?? "Usuário",
    role: data?.role === "admin" ? "admin" : "user",
    avatarUrl: data?.avatarUrl ?? null,
    createdAt: data?.createdAt ?? new Date(0).toISOString(),
  };
}

// Cria o perfil do próprio usuário logo após o cadastro (role sempre "user";
// as regras recusam qualquer outro valor vindo do cliente).
export async function createOwnProfile(userId: string, name: string): Promise<void> {
  const now = new Date().toISOString();
  await setDoc(profileRef(userId), {
    name: name || "Usuário",
    role: "user",
    avatarUrl: null,
    createdAt: now,
    updatedAt: now,
  });
}

export async function fetchProfile(userId: string): Promise<Profile> {
  const snap = await getDoc(profileRef(userId));
  if (!snap.exists()) {
    // Conta criada sem perfil (ex: cadastro interrompido) — cria na hora.
    await createOwnProfile(userId, "Usuário");
    return fetchProfile(userId);
  }
  return mapProfile(snap.id, snap.data());
}

export async function updateProfile(
  userId: string,
  patch: {
    name?: string;
    avatarUrl?: string | null;
  }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.avatarUrl !== undefined) payload.avatarUrl = patch.avatarUrl;
  await updateDoc(profileRef(userId), payload);
}

// O projeto está no plano Spark (sem Cloud Storage), então a foto vai direto no
// documento do perfil como data URL. O AvatarEditModal já entrega um JPEG
// 512x512 comprimido (~50–150 KB), bem abaixo do limite de 1 MiB por documento.
const MAX_AVATAR_BYTES = 700 * 1024;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Falha ao ler a imagem."));
    reader.readAsDataURL(blob);
  });
}

export async function uploadAvatar(
  userId: string,
  uri: string,
  contentType: string
): Promise<string> {
  let dataUrl: string;
  if (uri.startsWith("data:")) {
    dataUrl = uri;
  } else {
    const response = await fetch(uri);
    const blob = await response.blob();
    dataUrl = await blobToDataUrl(blob);
  }

  // Alguns blobs vêm sem tipo (ex: application/octet-stream) — força o informado.
  dataUrl = dataUrl.replace(/^data:[^;]*;/, `data:${contentType || "image/jpeg"};`);

  if (dataUrl.length > MAX_AVATAR_BYTES) {
    throw new Error("A imagem ficou grande demais. Tente recortar ou escolher outra foto.");
  }

  await updateProfile(userId, { avatarUrl: dataUrl });
  return dataUrl;
}

export async function removeAvatar(userId: string, _currentAvatarUrl: string): Promise<void> {
  await updateProfile(userId, { avatarUrl: null });
}

// Só funciona pra quem tem role = "admin" (regras do Firestore) — usado pelo
// painel admin pra listar todos os usuários do app.
export async function fetchAllProfiles(): Promise<Profile[]> {
  const snap = await getDocs(collection(db, "profiles"));
  return snap.docs
    .map((d) => mapProfile(d.id, d.data()))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// Cadastra a conta do aluno com uma senha provisória definida pelo staff.
// Sem Cloud Functions (plano Spark), a conta é criada numa SEGUNDA instância do
// Firebase Auth em memória — assim o admin continua logado na instância
// principal. O perfil é gravado pelo admin (as regras só deixam admin criar
// perfil de outra pessoa).
export async function createStudent(
  name: string,
  email: string,
  password: string
): Promise<{ id: string }> {
  const secondaryApp = initializeApp(firebaseConfig, `create-student-${Date.now()}`);
  try {
    const secondaryAuth = getAuth(secondaryApp);
    await setPersistence(secondaryAuth, inMemoryPersistence);

    let uid: string;
    try {
      const { user } = await createUserWithEmailAndPassword(secondaryAuth, email, password);
      await updateAuthProfile(user, { displayName: name });
      uid = user.uid;
    } catch (err) {
      throw new Error(authErrorMessage(err));
    }

    const now = new Date().toISOString();
    await setDoc(profileRef(uid), {
      name,
      role: "user",
      avatarUrl: null,
      createdAt: now,
      updatedAt: now,
    });

    await signOut(secondaryAuth);
    return { id: uid };
  } finally {
    await deleteApp(secondaryApp);
  }
}

async function deleteCollection(userId: string, name: string): Promise<void> {
  const snap = await getDocs(collection(db, "profiles", userId, name));
  for (let i = 0; i < snap.docs.length; i += 450) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

// Apaga o perfil (só admin, via regras) e toda a árvore de dados do usuário
// (treinos, sessões, água). NÃO apaga a credencial de login no Firebase Auth —
// isso exige o Admin SDK (servidor). Remova o login em Authentication > Users.
export async function deleteProfile(userId: string): Promise<void> {
  await deleteCollection(userId, "workouts");
  await deleteCollection(userId, "sessions");
  await deleteCollection(userId, "water_logs");
  await deleteDoc(profileRef(userId));
}
