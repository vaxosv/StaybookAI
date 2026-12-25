-- Retain only Groq accounting. Delete non-Groq generations first to satisfy
-- the request foreign key, then remove parents left without generations.
DELETE FROM public.staybook_ai_generations
WHERE requested_model NOT LIKE 'groq:%';

DELETE FROM public.staybook_ai_requests
WHERE id NOT IN (
  SELECT request_id FROM public.staybook_ai_generations
);
