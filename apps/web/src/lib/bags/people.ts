/** Who may use the bag studio. Pure rules; the list itself lives in Firestore, never in this public repository. */
export type Person = { email: string; addedAt: string; joinedAt?: string };

export const MAX_PEOPLE = 30;

/** Gmail ignores dots and +tags, so one inbox is one person however its address was typed. */
export function canonicalEmail(value: string) {
  const email = value.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  const domain = email.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return email;
  return `${email.slice(0, at).split("+")[0].replace(/\./g, "")}@gmail.com`;
}

export function validEmail(value: string) {
  const email = value.trim();
  return email.length <= 200 && /^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]{2,}$/.test(email);
}

export function readPeople(value: unknown): Person[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const person = (item ?? {}) as Partial<Person>;
    return typeof person.email === "string" && validEmail(person.email)
      ? [{ email: person.email, addedAt: String(person.addedAt ?? ""), ...(typeof person.joinedAt === "string" ? { joinedAt: person.joinedAt } : {}) }]
      : [];
  });
}

export const findPerson = (people: Person[], email: string) =>
  people.find((person) => canonicalEmail(person.email) === canonicalEmail(email));

export function addPerson(people: Person[], email: string, now: string): Person[] {
  return findPerson(people, email) ? people : [...people, { email: email.trim().toLowerCase(), addedAt: now }];
}

export const removePerson = (people: Person[], email: string) =>
  people.filter((person) => canonicalEmail(person.email) !== canonicalEmail(email));
