// PATTERN: Service/Repository — única puerta al gateway; los componentes no conocen URLs ni fetch
export function createTasksRepository(http) {
  return {
    // Perfil del usuario autenticado
    async getMe() {
      const res = await http.request('GET', '/me', {})
      return res.data
    },

    // Página de tareas; q y cursor solo se envían si tienen valor
    async listTasks({ q, cursor, limit = 20 } = {}) {
      const query = { limit }
      if (q) query.q = q
      if (cursor !== undefined) query.cursor = cursor
      const res = await http.request('GET', '/tasks', { query })
      return res.data
    },

    // El título se recorta antes de enviarlo
    async createTask({ title, description = '' }) {
      const res = await http.request('POST', '/tasks', {
        body: { title: title.trim(), description },
      })
      return res.data
    },

    async updateTask(id, { completed }) {
      const res = await http.request('PATCH', `/tasks/${encodeURIComponent(id)}`, {
        body: { completed },
      })
      return res.data
    },

    async deleteTask(id) {
      await http.request('DELETE', `/tasks/${encodeURIComponent(id)}`, {})
    },
  }
}
