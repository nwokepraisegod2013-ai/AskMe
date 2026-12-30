import { available } from '@/lib/providers';
export const dynamic = 'force-dynamic';
export const GET = () => Response.json(available);
