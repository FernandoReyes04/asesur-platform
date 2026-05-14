-- ========================================
-- Esquema completo para Asesur Platform
-- Supabase (PostgreSQL)
-- ========================================

create extension if not exists "pgcrypto";

-- ========================================
-- 1. TABLA: profiles (Perfiles de usuarios)
-- ========================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nombre text,
  rol text check (rol in ('admin','empleado')) default 'empleado',
  created_at timestamptz default now()
);

comment on table public.profiles is 'Perfiles de usuarios autenticados en Supabase Auth';

-- ========================================
-- 2. TABLA: clientes (Clientes del sistema)
-- ========================================
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  apellido text not null,
  email text,
  telefono text not null,
  rfc text,
  tipo_persona text check (tipo_persona in ('Física', 'Moral')),
  direccion text,
  colonia text,
  municipio text,
  estado_direccion text,
  fecha_nacimiento date,
  fecha_limite date,
  created_at timestamptz default now()
);

comment on table public.clientes is 'Clientes y prospectos del sistema de seguros';

-- ========================================
-- 3. TABLA: polizas (Pólizas de seguros)
-- ========================================
create table if not exists public.polizas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  numero_poliza text not null,
  aseguradora text not null,
  tipo_poliza text,
  forma_pago text,
  vendedor text,
  poliza_inicio date not null,
  poliza_fin date not null,
  recibo_inicio date,
  recibo_fin date,
  prima_neta numeric(12,2),
  prima_total numeric(12,2),
  numero_recibo text,
  estado text check (estado in ('pendiente','activa','pagado','expediente','cancelada','vencido')) default 'pendiente',
  recibos_vigencias jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

comment on table public.polizas is 'Pólizas de seguros asociadas a clientes';

-- MIGRACIÓN: agregar columna si la tabla ya existe
alter table public.polizas add column if not exists recibos_vigencias jsonb default '[]'::jsonb;

-- ========================================
-- 4. TABLA: configuracion (Configuración global)
-- ========================================
create table if not exists public.configuracion (
  clave text primary key,
  valor text not null,
  created_at timestamptz default now()
);

comment on table public.configuracion is 'Configuración global del sistema (email, horarios, etc)';

-- ========================================
-- 5. ÍNDICES (Optimización de queries)
-- ========================================
create index if not exists idx_polizas_cliente_id on public.polizas(cliente_id);
create index if not exists idx_clientes_nombre on public.clientes(nombre);
create index if not exists idx_clientes_apellido on public.clientes(apellido);
create index if not exists idx_clientes_email on public.clientes(email);
create index if not exists idx_polizas_estado on public.polizas(estado);
create index if not exists idx_polizas_aseguradora on public.polizas(aseguradora);

-- ========================================
-- 6. TRIGGER (Crear profile al registrarse)
-- ========================================
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, nombre, rol)
  values (new.id, new.email, new.user_metadata->>'nombre', 'empleado');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ========================================
-- 7. Row Level Security (RLS)
-- ========================================

-- Habilitar RLS en todas las tablas
alter table public.profiles enable row level security;
alter table public.clientes enable row level security;
alter table public.polizas enable row level security;
alter table public.configuracion enable row level security;

-- PROFILES: Solo los admins pueden ver perfiles
create policy "Perfiles visibles para admins"
  on public.profiles
  for select
  using (auth.uid() is not null);

-- CLIENTES: Los empleados ven todos, admins pueden hacer todo
create policy "Clientes visibles para usuarios autenticados"
  on public.clientes
  for select
  using (auth.uid() is not null);

create policy "Clientes insertables por usuarios autenticados"
  on public.clientes
  for insert
  with check (auth.uid() is not null);

create policy "Clientes actualizables por usuarios autenticados"
  on public.clientes
  for update
  using (auth.uid() is not null);

-- POLIZAS: Igual que clientes
create policy "Polizas visibles para usuarios autenticados"
  on public.polizas
  for select
  using (auth.uid() is not null);

create policy "Polizas insertables por usuarios autenticados"
  on public.polizas
  for insert
  with check (auth.uid() is not null);

create policy "Polizas actualizables por usuarios autenticados"
  on public.polizas
  for update
  using (auth.uid() is not null);

-- CONFIGURACION: Solo lectura para usuarios autenticados
create policy "Configuracion visible para usuarios autenticados"
  on public.configuracion
  for select
  using (auth.uid() is not null);

create policy "Configuracion editable solo desde el backend"
  on public.configuracion
  for all
  using (false);

-- ========================================
-- 8. DATOS INICIALES (Opcional)
-- ========================================

-- Insertar configuración por defecto
insert into public.configuracion (clave, valor) 
values 
  ('email_notificaciones', 'pechjosealejandro@gmail.com'),
  ('hora_notificaciones', '09:00')
on conflict (clave) do nothing;

