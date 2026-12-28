package br.com.pedimova.notification.core.security;

import java.util.Arrays;
import java.util.Optional;

/**
 * The four access profiles of the functional specification, as realm roles of the
 * identity provider. Only these names grant anything; any other role of a token, such as
 * a default role of Keycloak or a name in other letters, is ignored.
 */
public enum AccessProfile {

	ADMIN, ATTENDANT, STOCK_CLERK, FINANCE;

	/**
	 * The authority Spring Security checks for this profile, as in ROLE_ADMIN.
	 * @return the name with the role prefix
	 */
	public String authority() {
		return "ROLE_" + name();
	}

	/**
	 * The profile of a role name, written exactly as the profile is.
	 * @param role a role of a token
	 * @return the profile, or empty when the role is not one of the four
	 */
	public static Optional<AccessProfile> named(String role) {
		return Arrays.stream(values()).filter((profile) -> profile.name().equals(role)).findFirst();
	}

}
