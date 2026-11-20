CREATE TABLE public.project_build_runs (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 user_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','cancelled','completed','failed')),
 held numeric NOT NULL DEFAULT 0, free_fix boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.project_build_runs TO service_role;
ALTER TABLE public.project_build_runs ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.start_project_build(_id uuid, _project uuid, _user uuid, _held numeric, _allow_free boolean, _free_fix boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.project_build_runs; b record;
BEGIN
 IF _held < 0 OR NOT EXISTS (SELECT 1 FROM public.projects WHERE id=_project AND user_id=_user) THEN RAISE EXCEPTION 'Forbidden'; END IF;
 INSERT INTO public.project_build_runs(id,project_id,user_id) VALUES (_id,_project,_user) ON CONFLICT(id) DO NOTHING;
 SELECT * INTO r FROM public.project_build_runs WHERE id=_id FOR UPDATE;
 IF r.user_id<>_user OR r.project_id<>_project THEN RAISE EXCEPTION 'Forbidden'; END IF;
 IF r.status='cancelled' THEN RETURN jsonb_build_object('status','cancelled'); END IF;
 IF r.status<>'pending' THEN RAISE EXCEPTION 'Build already started'; END IF;
 SELECT * INTO b FROM public.spend_credits_frac(_user,_held,_allow_free);
 IF NOT b.ok THEN RAISE EXCEPTION 'Not enough credits'; END IF;
 UPDATE public.project_build_runs SET status='running',held=_held,free_fix=_free_fix WHERE id=_id;
 RETURN jsonb_build_object('status','running','balance',b.daily_credits+b.purchased_credits+b.carry);
END $$;

CREATE FUNCTION public.cancel_project_build(_id uuid, _project uuid, _user uuid, _failed boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.project_build_runs;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id=_project AND user_id=_user) THEN RAISE EXCEPTION 'Forbidden'; END IF;
 INSERT INTO public.project_build_runs(id,project_id,user_id,status) VALUES (_id,_project,_user,CASE WHEN _failed THEN 'failed' ELSE 'cancelled' END) ON CONFLICT(id) DO NOTHING;
 SELECT * INTO r FROM public.project_build_runs WHERE id=_id FOR UPDATE;
 IF r.user_id<>_user OR r.project_id<>_project THEN RAISE EXCEPTION 'Forbidden'; END IF;
 IF r.status IN ('pending','running') THEN
  IF r.held>0 THEN PERFORM public.grant_credits_frac(_user,r.held); END IF;
  IF r.free_fix THEN PERFORM public.release_free_fix(_user); END IF;
  UPDATE public.project_build_runs SET status=CASE WHEN _failed THEN 'failed' ELSE 'cancelled' END,held=0,free_fix=false WHERE id=_id;
  RETURN CASE WHEN _failed THEN 'failed' ELSE 'cancelled' END;
 END IF;
 RETURN r.status;
END $$;

CREATE FUNCTION public.finish_project_build(_id uuid, _user uuid, _operations jsonb, _apply boolean, _cost numeric, _description text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.project_build_runs; op jsonb; v_id uuid; v_number integer; b record;
BEGIN
 SELECT * INTO r FROM public.project_build_runs WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR r.user_id<>_user THEN RAISE EXCEPTION 'Forbidden'; END IF;
 IF r.status='cancelled' THEN RETURN jsonb_build_object('status','cancelled'); END IF;
 IF r.status<>'running' THEN RAISE EXCEPTION 'Build is not running'; END IF;
 IF _cost<0 OR _cost>r.held THEN RAISE EXCEPTION 'Invalid build cost'; END IF;
 -- Serialize saves with cancellation: either all files and billing commit, or Stop wins with neither.
 PERFORM 1 FROM public.projects WHERE id=r.project_id AND user_id=_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Forbidden'; END IF;
 IF _apply AND jsonb_array_length(_operations)>0 THEN
  SELECT COALESCE(MAX(version_number),0)+1 INTO v_number FROM public.project_versions WHERE project_id=r.project_id;
  INSERT INTO public.project_versions(project_id,user_id,version_number,description) VALUES(r.project_id,_user,v_number,_description) RETURNING id INTO v_id;
  INSERT INTO public.project_version_files(version_id,user_id,path,content) SELECT v_id,_user,path,content FROM public.project_files WHERE project_id=r.project_id;
  FOR op IN SELECT value FROM jsonb_array_elements(_operations) LOOP
   IF op->>'type'='DELETE_FILE' THEN
    DELETE FROM public.project_files WHERE project_id=r.project_id AND path=op->>'path';
   ELSIF op->>'type'='RENAME_FILE' THEN
    UPDATE public.project_files SET path=op->>'newPath',updated_at=now() WHERE project_id=r.project_id AND path=op->>'path';
   ELSIF op->>'type' IN ('CREATE_FILE','UPDATE_FILE') THEN
    INSERT INTO public.project_files(project_id,user_id,path,content) VALUES(r.project_id,_user,op->>'path',op->>'content') ON CONFLICT(project_id,path) DO UPDATE SET content=EXCLUDED.content,updated_at=now();
   ELSE RAISE EXCEPTION 'Invalid operation'; END IF;
  END LOOP;
 END IF;
 IF r.held>_cost THEN PERFORM public.grant_credits_frac(_user,r.held-_cost); END IF;
 UPDATE public.project_build_runs SET status='completed',held=_cost WHERE id=_id;
 SELECT * INTO b FROM public.spend_credits_frac(_user,0,true);
 RETURN jsonb_build_object('status','completed','balance',b.daily_credits+b.purchased_credits+b.carry);
END $$;
REVOKE ALL ON FUNCTION public.start_project_build(uuid,uuid,uuid,numeric,boolean,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.cancel_project_build(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finish_project_build(uuid,uuid,jsonb,boolean,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_project_build(uuid,uuid,uuid,numeric,boolean,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_project_build(uuid,uuid,uuid,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_project_build(uuid,uuid,jsonb,boolean,numeric,text) TO service_role;