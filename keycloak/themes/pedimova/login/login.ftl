<#import "template.ftl" as layout>
<#import "icones.ftl" as icones>
<#--
  User and password. Keycloak checks them; the Pedimova screens never see
  the password. A wrong user or password gets one message for both, next to
  the fields, so the page does not tell which of the two was wrong.
-->
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('username','password'); section>
    <#if section = "header">
        <span data-perfil-titulo>${msg("loginAccountTitle")}</span>
    <#elseif section = "form">
        <p class="descricao">${msg("pedimovaLoginDescription")}</p>

        <#if realm.password>
            <#assign erro = messagesPerField.existsError('username','password')>

            <#if erro>
                <div id="erro-entrada" class="aviso aviso-error" role="alert">
                    <@icones.alerta/>
                    <span class="aviso-texto">${kcSanitize(messagesPerField.getFirstError('username','password'))?no_esc}</span>
                </div>
            </#if>

            <form id="kc-form-login" class="formulario" action="${url.loginAction}" method="post">
                <#if !usernameHidden??>
                    <div class="campo">
                        <label for="username" class="campo-rotulo">${msg("username")}</label>
                        <input id="username" name="username" class="campo-entrada" type="text"
                               value="${(login.username!'')}" placeholder="${msg("pedimovaUsernamePlaceholder")}"
                               autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr"
                               required autofocus
                               <#if erro>aria-invalid="true" aria-describedby="erro-entrada"</#if>>
                    </div>
                </#if>

                <div class="campo">
                    <label for="password" class="campo-rotulo">${msg("password")}</label>
                    <input id="password" name="password" class="campo-entrada" type="password"
                           placeholder="${msg("pedimovaPasswordPlaceholder")}"
                           autocomplete="current-password" dir="ltr" required
                           <#if usernameHidden??>autofocus</#if>
                           <#if erro>aria-invalid="true" aria-describedby="erro-entrada"</#if>>
                </div>

                <div class="nota">
                    <@icones.chave/>
                    <div>
                        <p class="nota-titulo">${msg("pedimovaSecurityTitle")}</p>
                        <p class="nota-texto">${msg("pedimovaSecurityText")}</p>
                    </div>
                </div>

                <input type="hidden" id="id-hidden-input" name="credentialId" <#if auth.selectedCredential?has_content>value="${auth.selectedCredential}"</#if>>

                <button id="kc-login" name="login" class="botao botao-principal botao-bloco" type="submit"
                        data-enviando="${msg("pedimovaSubmitting")}">
                    <@icones.entrar/>
                    <span data-perfil-botao>${msg("doLogIn")}</span>
                </button>
            </form>
        </#if>
    </#if>
</@layout.registrationLayout>
