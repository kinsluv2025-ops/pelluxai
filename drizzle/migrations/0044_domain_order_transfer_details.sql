ALTER TABLE public.domain_orders
 ADD COLUMN IF NOT EXISTS transfer_method text,
 ADD COLUMN IF NOT EXISTS transfer_registrar text,
 ADD COLUMN IF NOT EXISTS transfer_account text,
 ADD COLUMN IF NOT EXISTS transfer_note text,
 ADD COLUMN IF NOT EXISTS transfer_updated_at timestamptz;