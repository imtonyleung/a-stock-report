export async function onRequest(context) {
  const { request, env } = context;
  try {
    const response = await env.API.fetch(request);
    return response;
  } catch (e) {
    return new Response(JSON.stringify({ error: 'API转发失败: ' + e.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}