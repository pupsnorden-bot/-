import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
export declare const initDb: () => void;
export declare const getDb: () => PrismaClient;
export declare const closeDb: () => Promise<void>;
