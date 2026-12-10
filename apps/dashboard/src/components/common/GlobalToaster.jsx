import { ToastContainer } from "react-toastify";
import { useTheme } from "../../context/ThemeContext.jsx";

import "react-toastify/dist/ReactToastify.css";

function GlobalToaster() {
  const { theme } = useTheme();

  return (
    <ToastContainer
      position="top-right"
      autoClose={3000}
      hideProgressBar={false}
      newestOnTop
      closeOnClick
      pauseOnHover
      draggable
      theme={theme}
      limit={4}
    />
  );
}

export default GlobalToaster;
