/*
 * Shows on the login page the profile chosen in the Pedimova (the "perfil"
 * parameter the screens add to the address). It only changes texts, the
 * icon and the color: the profile that counts is the one the account has in
 * Keycloak, checked by the screens and by the services after the login.
 *
 * The first page has the parameter in its address. After a wrong password
 * the address no longer has it, so the profile is kept in the session
 * storage of this tab, under the id of the login attempt (tab_id).
 */
(function () {
  "use strict";

  var PERFIS = {
    administrador: "Administrador",
    atendente: "Atendente",
    estoquista: "Estoquista",
    financeiro: "Financeiro",
  };
  var CHAVE = "pedimova.perfil.";

  function conhecido(valor) {
    return typeof valor === "string" && Object.prototype.hasOwnProperty.call(PERFIS, valor);
  }

  function ler(chave) {
    try {
      return window.sessionStorage.getItem(chave);
    } catch (erro) {
      return null;
    }
  }

  function guardar(chave, valor) {
    try {
      window.sessionStorage.setItem(chave, valor);
    } catch (erro) {
      // Without storage, a second attempt shows the page without the profile.
    }
  }

  var parametros = new URLSearchParams(window.location.search);
  var perfil = parametros.get("perfil");
  var tentativa = parametros.get("tab_id");

  if (!conhecido(perfil)) {
    perfil = tentativa ? ler(CHAVE + tentativa) : null;
  }

  var titulo = document.querySelector("[data-perfil-titulo]");
  var cartao = document.querySelector(".cartao");

  if (titulo && cartao && conhecido(perfil)) {
    cartao.setAttribute("data-perfil", perfil);
    titulo.textContent = "Entrar como " + PERFIS[perfil];
  }

  document.addEventListener("DOMContentLoaded", function () {
    var formulario = document.getElementById("kc-form-login");
    if (!formulario) {
      return;
    }

    var botao = formulario.querySelector("[data-perfil-botao]");
    if (botao && conhecido(perfil)) {
      botao.textContent = "Acessar painel " + PERFIS[perfil];
      var acao = new URL(formulario.action, window.location.href).searchParams.get("tab_id");
      if (acao) {
        guardar(CHAVE + acao, perfil);
      }
    }

    // The accounts of the public demonstration: the button fills the form, and
    // the person sends it.
    document.querySelectorAll("[data-usuario]").forEach(function (usar) {
      usar.addEventListener("click", function () {
        document.getElementById("username").value = usar.getAttribute("data-usuario");
        document.getElementById("password").value = usar.getAttribute("data-senha");
        document.getElementById("kc-login").focus();
      });
    });

    // One submission: a second press while the first is on its way does
    // nothing, and the button says that the login is under way.
    formulario.addEventListener("submit", function (evento) {
      if (formulario.hasAttribute("data-em-envio")) {
        evento.preventDefault();
        return;
      }
      formulario.setAttribute("data-em-envio", "");
      var enviar = document.getElementById("kc-login");
      if (enviar) {
        enviar.setAttribute("aria-disabled", "true");
        var texto = enviar.querySelector("[data-perfil-botao]");
        if (texto) {
          texto.textContent = enviar.getAttribute("data-enviando");
        }
      }
    });
  });
})();
