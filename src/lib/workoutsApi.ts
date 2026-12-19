import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import type { ExerciseCatalogItem } from "../components/ExercisePickerModal";
import type { WorkoutDraft } from "../components/WorkoutFormModal";
import { DEFAULT_REST_SECONDS } from "../constants/workout";
import { SYSTEM_EXERCISE_SEED, systemExerciseId } from "../constants/exerciseSeed";

// ---------------------------------------------------------
// Biblioteca de exercícios — exercises/{id}
//   userId (null = sistema), name, muscleGroup, equipment, demoMediaUrl, createdAt
// Visível a todos os usuários logados (biblioteca compartilhada).
// ---------------------------------------------------------

const exercisesCollection = collection(db, "exercises");

function mapExercise(id: string, data: any): ExerciseCatalogItem {
  return {
    id,
    name: data.name,
    muscleGroup: data.muscleGroup,
    equipment: data.equipment ?? "other",
    demoMediaUrl: data.demoMediaUrl ?? null,
  };
}

async function seedSystemExercises(): Promise<void> {
  const batch = writeBatch(db);
  const now = new Date().toISOString();
  for (const item of SYSTEM_EXERCISE_SEED) {
    batch.set(doc(exercisesCollection, systemExerciseId(item.name)), {
      userId: null,
      name: item.name,
      muscleGroup: item.muscleGroup,
      equipment: item.equipment,
      demoMediaUrl: null,
      createdAt: now,
    });
  }
  await batch.commit();
}

export async function fetchExerciseLibrary(): Promise<ExerciseCatalogItem[]> {
  let snap = await getDocs(exercisesCollection);
  if (snap.empty) {
    // Banco novo: semeia o catálogo padrão uma única vez.
    await seedSystemExercises();
    snap = await getDocs(exercisesCollection);
  }
  return snap.docs
    .map((d) => mapExercise(d.id, d.data()))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function insertCustomExercise(
  userId: string,
  item: Omit<ExerciseCatalogItem, "id">
): Promise<ExerciseCatalogItem> {
  const data = {
    userId,
    name: item.name,
    muscleGroup: item.muscleGroup,
    equipment: item.equipment,
    demoMediaUrl: item.demoMediaUrl ?? null,
    createdAt: new Date().toISOString(),
  };
  const ref = await addDoc(exercisesCollection, data);
  return mapExercise(ref.id, data);
}

// Exclui um exercício da biblioteca compartilhada (regras permitem o dono, um
// exercício "de sistema" sem dono, ou um admin). Os treinos guardam uma cópia
// do nome/grupo do exercício, então continuam funcionando após a exclusão.
export async function deleteExercise(id: string): Promise<void> {
  await deleteDoc(doc(exercisesCollection, id));
}

// ---------------------------------------------------------
// Treinos — profiles/{uid}/workouts/{id}
//   name, muscleGroups[], weekdays[], createdAt, updatedAt,
//   exercises: [{ id, exerciseId, name, muscleGroup, targetReps[],
//                 targetWeightKg[], setLabels[], restSeconds[], done }]
// (a ordem do array é a ordem dos exercícios no treino)
// ---------------------------------------------------------

type StoredWorkoutExercise = {
  id: string;
  exerciseId: string;
  name: string;
  muscleGroup: string;
  targetReps: number[];
  targetWeightKg: number[];
  setLabels: string[];
  restSeconds: number[];
  done: boolean;
};

const workoutsCollection = (userId: string) => collection(db, "profiles", userId, "workouts");

function mapWorkout(
  id: string,
  data: any,
  library: Map<string, ExerciseCatalogItem>
): WorkoutDraft & { createdAt: string } {
  const exercises: StoredWorkoutExercise[] = data.exercises ?? [];
  return {
    id,
    name: data.name,
    weekdays: data.weekdays ?? [],
    createdAt: data.createdAt ?? "",
    exercises: exercises.map((we) => {
      const current = library.get(we.exerciseId);
      const reps = we.targetReps ?? [];
      const weights = we.targetWeightKg ?? [];
      const labels = we.setLabels ?? [];
      const rests = we.restSeconds ?? [];
      return {
        id: we.id,
        exerciseId: we.exerciseId,
        name: current?.name ?? we.name ?? "",
        muscleGroup: current?.muscleGroup ?? we.muscleGroup ?? "",
        demoMediaUrl: current?.demoMediaUrl ?? null,
        collapsed: false,
        done: we.done ?? false,
        sets: reps.map((r, i) => ({
          id: `${we.id}-set-${i}`,
          reps: r,
          weightKg: weights[i] ?? 0,
          done: false,
          restSeconds: rests[i] ?? DEFAULT_REST_SECONDS,
          label: labels[i] || undefined,
        })),
      };
    }),
  };
}

export async function fetchWorkouts(userId: string): Promise<WorkoutDraft[]> {
  const [snap, librarySnap] = await Promise.all([
    getDocs(workoutsCollection(userId)),
    getDocs(exercisesCollection),
  ]);

  const library = new Map(librarySnap.docs.map((d) => [d.id, mapExercise(d.id, d.data())]));

  return snap.docs
    .map((d) => mapWorkout(d.id, d.data(), library))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(({ createdAt: _createdAt, ...workout }) => workout);
}

export async function saveWorkout(userId: string, draft: WorkoutDraft): Promise<string> {
  const muscleGroups = [...new Set(draft.exercises.map((e) => e.muscleGroup))];
  const weekdays = [...new Set(draft.weekdays)].sort();
  const now = new Date().toISOString();

  const exercises: StoredWorkoutExercise[] = draft.exercises.map((ex) => ({
    id: ex.id,
    exerciseId: ex.exerciseId,
    name: ex.name,
    muscleGroup: ex.muscleGroup,
    targetReps: ex.sets.map((s) => s.reps),
    targetWeightKg: ex.sets.map((s) => s.weightKg),
    setLabels: ex.sets.map((s) => s.label ?? ""),
    restSeconds: ex.sets.map((s) => s.restSeconds),
    done: ex.done,
  }));

  const ref = draft.id ? doc(workoutsCollection(userId), draft.id) : doc(workoutsCollection(userId));
  const batch = writeBatch(db);

  const payload: Record<string, unknown> = {
    name: draft.name,
    muscleGroups,
    weekdays,
    exercises,
    updatedAt: now,
  };
  if (!draft.id) payload.createdAt = now;
  batch.set(ref, payload, { merge: true });

  // Cada dia da semana pertence a um único treino: tira os dias escolhidos
  // de qualquer outro treino do usuário que já os ocupasse.
  if (weekdays.length > 0) {
    const others = await getDocs(
      query(workoutsCollection(userId), where("weekdays", "array-contains-any", weekdays))
    );
    for (const other of others.docs) {
      if (other.id === ref.id) continue;
      const remaining = (other.data().weekdays as number[]).filter((d) => !weekdays.includes(d));
      batch.update(other.ref, { weekdays: remaining, updatedAt: now });
    }
  }

  await batch.commit();
  return ref.id;
}

export async function deleteWorkoutRemote(userId: string, workoutId: string): Promise<void> {
  // Apaga também as sessões desse treino (equivale ao "on delete cascade").
  const sessions = await getDocs(
    query(collection(db, "profiles", userId, "sessions"), where("workoutId", "==", workoutId))
  );
  const batch = writeBatch(db);
  sessions.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(workoutsCollection(userId), workoutId));
  await batch.commit();
}

// Usado pelo painel admin pra mostrar quantos treinos cada usuário tem, sem
// buscar o conteúdo completo de todo mundo (uma contagem agregada por usuário).
export async function fetchWorkoutCountsByUser(userIds: string[]): Promise<Record<string, number>> {
  const entries = await Promise.all(
    userIds.map(async (id) => {
      const snap = await getCountFromServer(workoutsCollection(id));
      return [id, snap.data().count] as const;
    })
  );
  return Object.fromEntries(entries);
}
