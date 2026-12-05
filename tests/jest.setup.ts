import '@testing-library/jest-dom'
import publicConfig from '../config.public.json'

// Default Supabase clients created by tests target the development project.
process.env.VITE_SUPABASE_URL = publicConfig.SUPABASE_DEV_URL
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = publicConfig.SUPABASE_DEV_PUBLISHABLE_KEY
