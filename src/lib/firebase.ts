import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { initializeApp, getApp, getApps, FirebaseApp, FirebaseOptions } from "firebase/app";
import { getAuth, initializeAuth, Auth, Persistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

export const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) {
  throw new Error(
    "Defina as variáveis EXPO_PUBLIC_FIREBASE_* em um arquivo .env na raiz do projeto (veja .env.example)."
  );
}

export const firebaseApp: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

// No web o getAuth já persiste a sessão no IndexedDB. No iOS/Android é preciso
// passar a persistência do AsyncStorage, senão o usuário é deslogado a cada
// abertura do app. getReactNativePersistence só existe no build "react-native"
// do @firebase/auth (resolvido pelo Metro), por isso o require dinâmico.
function createAuth(): Auth {
  if (Platform.OS === "web") return getAuth(firebaseApp);
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { getReactNativePersistence } = require("firebase/auth") as {
      getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
    };
    return initializeAuth(firebaseApp, { persistence: getReactNativePersistence(AsyncStorage) });
  } catch {
    // initializeAuth lança se já foi chamado (ex: fast refresh) — reaproveita a instância.
    return getAuth(firebaseApp);
  }
}

export const auth = createAuth();
export const db = getFirestore(firebaseApp);
