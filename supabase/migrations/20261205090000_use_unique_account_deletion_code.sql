begin;

create table public.gpaway_account_deletion_code (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  code_hash text not null,
  issued_at timestamptz not null
);
alter table public.gpaway_account_deletion_code enable row level security;
revoke all on public.gpaway_account_deletion_code from public, anon, authenticated;

create function public.gpaway_issue_deletion_code(account_id uuid, account_email text, code_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.gpaway_account_deletion_code as previous (user_id, email, code_hash, issued_at)
    values (account_id, account_email, code_hash, statement_timestamp())
  on conflict (user_id) do update
    set email = excluded.email, code_hash = excluded.code_hash, issued_at = excluded.issued_at
    where previous.issued_at <= statement_timestamp() - interval '60 seconds';
  return found;
end;
$$;
revoke all on function public.gpaway_issue_deletion_code(uuid, text, text) from public, anon, authenticated;
grant execute on function public.gpaway_issue_deletion_code(uuid, text, text) to service_role;

revoke all on function public.gpaway_delete_own_account() from public, anon, authenticated;
create function public.gpaway_delete_own_account(account_id uuid, submitted_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.gpaway_account_deletion_code as pending
  using auth.users as account
  where pending.user_id = account_id and account.id = pending.user_id
    and pending.email = account.email and pending.code_hash = submitted_hash
    and pending.issued_at >= statement_timestamp() - interval '5 minutes';
  if not found then
    raise exception 'Invalid or expired account deletion code' using errcode = '42501';
  end if;
  delete from auth.users where id = account_id;
end;
$$;
revoke all on function public.gpaway_delete_own_account(uuid, text) from public, anon, authenticated;
grant execute on function public.gpaway_delete_own_account(uuid, text) to service_role;

commit;
