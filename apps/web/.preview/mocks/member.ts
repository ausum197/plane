const names: any = { u1: "Dorian", u2: "Mara", u3: "Ines" };
export const useMember = () => ({ getUserDetails: (id: string) => ({ display_name: names[id], avatar_url: "" }) });
