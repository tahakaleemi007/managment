-- Migration 3: Admin account management RPC (activate/deactivate user or reset PIN)

CREATE OR REPLACE FUNCTION public.admin_update_shop_user(
  p_admin_username text,
  p_admin_passcode text,
  p_target_user_id uuid,
  p_active boolean DEFAULT NULL,
  p_new_passcode text DEFAULT NULL
)
RETURNS TABLE (id uuid, username text, display_name text, role text, active boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin public.shop_users;
  v_target public.shop_users;
BEGIN
  SELECT * INTO v_admin
  FROM public.shop_users
  WHERE username = lower(COALESCE(public.sanitize_text_field(p_admin_username, 40), ''))
    AND role = 'admin'
    AND active = true
    AND passcode_hash = extensions.crypt(COALESCE(p_admin_passcode, ''), passcode_hash);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Valid Admin credentials required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_target
  FROM public.shop_users
  WHERE shop_users.id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User account not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF p_active = false AND v_target.id = v_admin.id THEN
    RAISE EXCEPTION 'You cannot deactivate your own Admin account.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_new_passcode IS NOT NULL AND char_length(p_new_passcode) < 4 THEN
    RAISE EXCEPTION 'PIN / passcode must be at least 4 characters.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.shop_users
  SET
    active = COALESCE(p_active, shop_users.active),
    passcode_hash = CASE
      WHEN p_new_passcode IS NOT NULL THEN extensions.crypt(p_new_passcode, extensions.gen_salt('bf'))
      ELSE shop_users.passcode_hash
    END
  WHERE shop_users.id = p_target_user_id
  RETURNING * INTO v_target;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_name, actor_role, summary)
  VALUES (
    'user_updated',
    'shop_user',
    v_target.username,
    v_admin.display_name,
    'admin',
    format('Updated account %s (active=%s%s)', v_target.display_name, v_target.active, CASE WHEN p_new_passcode IS NOT NULL THEN ', PIN reset' ELSE '' END)
  );

  RETURN QUERY
  SELECT v_target.id, v_target.username, v_target.display_name, v_target.role, v_target.active;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_shop_user(text, text, uuid, boolean, text) TO anon, authenticated;
