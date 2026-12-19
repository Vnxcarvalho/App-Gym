// Catálogo padrão da biblioteca compartilhada (exercícios "de sistema",
// userId = null). Equivale às seeds das migrations do Supabase
// (20260803000002 e 20260803000005). Gravado no Firestore com id determinístico
// ("sys-<slug>") na primeira vez que a biblioteca é carregada vazia.
export const SYSTEM_EXERCISE_SEED: { name: string; muscleGroup: string; equipment: string }[] = [
  { name: "Agachamento Livre", muscleGroup: "legs", equipment: "barbell" },
  { name: "Leg Press 45°", muscleGroup: "legs", equipment: "machine" },
  { name: "Cadeira Extensora", muscleGroup: "legs", equipment: "machine" },
  { name: "Stiff com Barra", muscleGroup: "legs", equipment: "barbell" },
  { name: "Supino Reto", muscleGroup: "chest", equipment: "barbell" },
  { name: "Supino Inclinado", muscleGroup: "chest", equipment: "dumbbell" },
  { name: "Crucifixo", muscleGroup: "chest", equipment: "dumbbell" },
  { name: "Puxada Alta", muscleGroup: "back", equipment: "cable" },
  { name: "Remada Curvada", muscleGroup: "back", equipment: "barbell" },
  { name: "Remada Baixa", muscleGroup: "back", equipment: "cable" },
  { name: "Desenvolvimento Militar", muscleGroup: "shoulders", equipment: "barbell" },
  { name: "Elevação Lateral", muscleGroup: "shoulders", equipment: "dumbbell" },
  { name: "Rosca Direta", muscleGroup: "biceps", equipment: "barbell" },
  { name: "Tríceps Corda", muscleGroup: "triceps", equipment: "cable" },
  { name: "Panturrilha em Pé", muscleGroup: "calves", equipment: "machine" },
  { name: "Abdominal Supra", muscleGroup: "abs", equipment: "bodyweight" },
  { name: "Supino Inclinado no Smith", muscleGroup: "chest", equipment: "machine" },
  { name: "Desenvolvimento com Halter", muscleGroup: "shoulders", equipment: "dumbbell" },
  { name: "Cadeira Adutora", muscleGroup: "legs", equipment: "machine" },
  { name: "RDL (Levantamento Romeno)", muscleGroup: "legs", equipment: "barbell" },
  { name: "Cadeira Flexora", muscleGroup: "legs", equipment: "machine" },
  { name: "Desenvolvimento no Smith", muscleGroup: "shoulders", equipment: "machine" },
  { name: "Supino Reto com Halter", muscleGroup: "chest", equipment: "dumbbell" },
  { name: "Crucifixo Inclinado na Polia", muscleGroup: "chest", equipment: "cable" },
  { name: "Cadeira Abdutora", muscleGroup: "legs", equipment: "machine" },
  { name: "Mesa Flexora", muscleGroup: "legs", equipment: "machine" },
  { name: "Flexor Unilateral", muscleGroup: "legs", equipment: "machine" },
  { name: "Elevação Pélvica", muscleGroup: "glutes", equipment: "barbell" },
  { name: "Adução de Glúteo na Polia", muscleGroup: "glutes", equipment: "cable" },
  { name: "Coice na Polia", muscleGroup: "glutes", equipment: "cable" },
];

export function systemExerciseId(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `sys-${slug}`;
}
