export declare const processStudentMessage: (userId: string, message: string) => Promise<{
    reply: string;
    category: "math" | "physics" | "psychology" | "general";
    sentiment: number;
    userXP: number;
    userLevel: number;
    userCoins: number;
}>;
