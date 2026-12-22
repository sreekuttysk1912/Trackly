
import api from './api';

async function testConnection() {
  try {
    const response = await api.get('expenses/');
    console.log('Backend connected successfully!');
    console.log('Expenses:', response.data);
  } catch (error) {
    console.error('Backend connection failed:', error.message);
  }
}

testConnection();
