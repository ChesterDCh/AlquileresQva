import AsyncStorage from '@react-native-async-storage/async-storage';

const TOKEN_KEY = 'rentafacil_token';

export const getToken = () => AsyncStorage.getItem(TOKEN_KEY);
export const setToken = (token: string | null) =>
  token ? AsyncStorage.setItem(TOKEN_KEY, token) : AsyncStorage.removeItem(TOKEN_KEY);
