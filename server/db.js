import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';


dotenv.config();

let prismaInstance = null;
let isConnected = false;
let connectionAttempted = false;

export function getPrismaClient() {
  if (!prismaInstance && process.env.DATABASE_URL) {
    prismaInstance = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
    });
  }
  return prismaInstance;
}

export async function verifyDatabaseConnection() {
  const client = getPrismaClient();
  if (!client) {
    isConnected = false;
    connectionAttempted = true;
    return {
      connected: false,
      error: 'DATABASE_URL environment variable is not defined or configured.'
    };
  }

  try {
    // Run simple query to verify live PostgreSQL connection
    await client.$queryRaw`SELECT 1 as test_connection;`;
    isConnected = true;
    connectionAttempted = true;
    return { connected: true };
  } catch (err) {
    isConnected = false;
    connectionAttempted = true;
    console.error('PostgreSQL Connection Verification Failed:', err.message);
    return {
      connected: false,
      error: err.message
    };
  }
}

export function isDbConnected() {
  return isConnected;
}

export function hasAttemptedConnection() {
  return connectionAttempted;
}

export async function disconnectDatabase() {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    isConnected = false;
    prismaInstance = null;
  }
}
