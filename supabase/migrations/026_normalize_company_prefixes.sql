-- Normalize company prefixes to "CV." and "PT." with a single trailing space.
-- Only touches names that start with CV/PT followed by a dot or whitespace.

with normalized as (
  select id, name,
    case
      when btrim(name) ~* '^(cv|pt)(\.|[[:space:]])'
        then upper(left(btrim(name), 2)) || '. '
          || regexp_replace(btrim(name), '^(cv|pt)(\.|[[:space:]])[[:space:]]*', '', 'i')
      else name
    end as new_name
  from public.m_customer
)
update public.m_customer c
set name = n.new_name
from normalized n
where c.id = n.id and c.name is distinct from n.new_name;

with normalized as (
  select id, name,
    case
      when btrim(name) ~* '^(cv|pt)(\.|[[:space:]])'
        then upper(left(btrim(name), 2)) || '. '
          || regexp_replace(btrim(name), '^(cv|pt)(\.|[[:space:]])[[:space:]]*', '', 'i')
      else name
    end as new_name
  from public.m_supplier
)
update public.m_supplier s
set name = n.new_name
from normalized n
where s.id = n.id and s.name is distinct from n.new_name;

with normalized as (
  select code, supplier,
    case
      when btrim(supplier) ~* '^(cv|pt)(\.|[[:space:]])'
        then upper(left(btrim(supplier), 2)) || '. '
          || regexp_replace(btrim(supplier), '^(cv|pt)(\.|[[:space:]])[[:space:]]*', '', 'i')
      else supplier
    end as new_supplier
  from public.materials
)
update public.materials m
set supplier = n.new_supplier
from normalized n
where m.code = n.code and m.supplier is distinct from n.new_supplier;

update public.meta_kv
set value = jsonb_set(
  value,
  '{company}',
  to_jsonb(
    upper(left(btrim(value->>'company'), 2)) || '. '
    || regexp_replace(btrim(value->>'company'), '^(cv|pt)(\.|[[:space:]])[[:space:]]*', '', 'i')
  )
)
where key = 'app'
  and value ? 'company'
  and btrim(value->>'company') ~* '^(cv|pt)(\.|[[:space:]])';
