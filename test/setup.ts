import 'fake-indexeddb/auto'
import { vi } from 'vitest'

vi.stubEnv('VITE_SUPABASE_URL', '')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
