begin;

-- "Bize Ulaşın" mesajları. Tabloya doğrudan erişim yok; yalnız aşağıdaki fonksiyonlar okur ve yazar.
create table odak.contact_messages (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 3 and 100),
  email text not null check (char_length(email) <= 150),
  subject text not null check (char_length(subject) between 2 and 120),
  message text not null check (char_length(message) between 2 and 1000),
  kvkk_accepted_at timestamptz not null default clock_timestamp(),
  marketing_consent boolean not null default false,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  assignee text not null default '' check (char_length(assignee) <= 80),
  resolution_note text not null default '' check (char_length(resolution_note) <= 1000),
  -- Hizmet süresi ölçümü için: sonraki düzenlemeler updated_at'i değiştirse de bu iki an sabit kalır.
  first_response_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index contact_messages_created on odak.contact_messages (created_at desc);
alter table odak.contact_messages enable row level security;
revoke all on odak.contact_messages from public;

-- Günlük tavan, herkese açık formun tabloyu şişirmesini sınırlar. Tavan doluysa null döner.
create function odak.submit_contact_message(
  p_name text, p_email text, p_subject text, p_message text, p_marketing_consent boolean
) returns uuid language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_id uuid;
begin
  if (select count(*) from odak.contact_messages
      where created_at > pg_catalog.clock_timestamp() - interval '1 day') >= 500 then
    return null;
  end if;
  insert into odak.contact_messages (full_name, email, subject, message, marketing_consent)
  values (p_name, p_email, p_subject, p_message, coalesce(p_marketing_consent, false))
  returning id into v_id;
  return v_id;
end
$$;
revoke all on function odak.submit_contact_message(text, text, text, text, boolean) from public;
grant execute on function odak.submit_contact_message(text, text, text, text, boolean) to odak_booking_writer;

create function odak.crm_list_contact_messages()
returns jsonb language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
  from (select * from odak.contact_messages order by created_at desc limit 250) x
$$;
revoke all on function odak.crm_list_contact_messages() from public;
grant execute on function odak.crm_list_contact_messages() to odak_admin_bridge;

-- Durum yalnız ileri gider (open → in_progress → resolved → closed). Kayıt yoksa null döner.
create function odak.crm_update_contact_message(
  p_id uuid, p_status text, p_assignee text, p_resolution_note text
) returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_row odak.contact_messages%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  select * into v_row from odak.contact_messages m where m.id = p_id for update;
  if not found then
    return null;
  end if;
  if p_status is null or p_status not in ('open', 'in_progress', 'resolved', 'closed') then
    raise exception using errcode = '22023', message = 'invalid_status';
  end if;
  if p_status <> v_row.status and (v_row.status, p_status) not in
     (('open', 'in_progress'), ('in_progress', 'resolved'), ('resolved', 'closed')) then
    raise exception using errcode = '22023', message = 'invalid_transition';
  end if;
  update odak.contact_messages m set
    status = p_status,
    assignee = coalesce(p_assignee, ''),
    resolution_note = coalesce(p_resolution_note, ''),
    first_response_at = case when p_status <> 'open' then coalesce(m.first_response_at, v_now) end,
    resolved_at = case when p_status in ('resolved', 'closed') then coalesce(m.resolved_at, v_now) end,
    updated_at = v_now
  where m.id = p_id
  returning * into v_row;
  return pg_catalog.to_jsonb(v_row);
end
$$;
revoke all on function odak.crm_update_contact_message(uuid, text, text, text) from public;
grant execute on function odak.crm_update_contact_message(uuid, text, text, text) to odak_admin_bridge;

commit;
